/**
 * Firebase connection for the admin panel: sign-in, loading everything the panel edits,
 * and saving changes back. admin.js calls window.RRI_CLOUD; this module announces itself
 * with an "rri-cloud-ready" event because module scripts run after classic ones.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  setPersistence, browserSessionPersistence, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, getDocs, doc, getDoc, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp(window.RRI_FIREBASE);
const auth = getAuth(app);
const db = getFirestore(app);

// Admin stays signed in for the browser tab only
setPersistence(auth, browserSessionPersistence).catch(() => {});

const LISTS = ['products', 'consultations', 'enquiries'];

// JSON of each document as last loaded/saved, so a save only writes what changed
const synced = { products: new Map(), consultations: new Map(), enquiries: new Map(), settings: null };

// Records keep their Firestore document id in _doc (public form submissions get random ids)
function docId(record) {
  return record._doc || record.id;
}

function stripLocal(record) {
  const { _doc, ...rest } = record;
  // Firestore rejects undefined values
  return JSON.parse(JSON.stringify(rest));
}

async function loadList(name) {
  const snap = await getDocs(collection(db, name));
  const list = snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id, _doc: d.id }));
  synced[name] = new Map(list.map(r => [r._doc, JSON.stringify(stripLocal(r))]));
  return list;
}

async function loadAll() {
  const [products, consultations, enquiries, settingsSnap] = await Promise.all([
    loadList('products'), loadList('consultations'), loadList('enquiries'), getDoc(doc(db, 'site', 'settings'))
  ]);
  products.sort((a, b) => (a.order || 0) - (b.order || 0));
  const newestFirst = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  consultations.sort(newestFirst);
  enquiries.sort(newestFirst);
  const settings = settingsSnap.exists() ? settingsSnap.data() : null;
  synced.settings = settings ? JSON.stringify(settings) : null;
  return { products, consultations, enquiries, settings };
}

// Write the differences between `state` and what Firestore last had
async function sync(state) {
  const ops = [];
  LISTS.forEach(name => {
    const seen = new Set();
    (state[name] || []).forEach((record, index) => {
      if (!record._doc) record._doc = record.id;
      const data = stripLocal(name === 'products' ? { ...record, order: index } : record);
      const id = docId(record);
      const json = JSON.stringify(data);
      seen.add(id);
      if (synced[name].get(id) !== json) ops.push({ type: 'set', ref: doc(db, name, id), data, name, id, json });
    });
    synced[name].forEach((_, id) => {
      if (!seen.has(id)) ops.push({ type: 'delete', ref: doc(db, name, id), name, id });
    });
  });
  const settingsJson = JSON.stringify(stripLocal(state.settings || {}));
  if (settingsJson !== synced.settings) {
    ops.push({ type: 'set', ref: doc(db, 'site', 'settings'), data: JSON.parse(settingsJson), name: 'settings', json: settingsJson });
  }
  if (!ops.length) return 0;

  // Firestore batches hold up to 500 writes
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach(op => (op.type === 'set' ? batch.set(op.ref, op.data) : batch.delete(op.ref)));
    await batch.commit();
  }
  ops.forEach(op => {
    if (op.name === 'settings') synced.settings = op.json;
    else if (op.type === 'set') synced[op.name].set(op.id, op.json);
    else synced[op.name].delete(op.id);
  });
  return ops.length;
}

window.RRI_CLOUD = {
  signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
  signOut: () => signOut(auth),
  resetPassword: email => sendPasswordResetEmail(auth, email),
  onAuthChange: cb => onAuthStateChanged(auth, cb),
  currentUser: () => auth.currentUser,
  loadAll,
  sync
};
window.dispatchEvent(new Event('rri-cloud-ready'));
