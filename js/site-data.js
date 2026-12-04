/**
 * Loads the admin-managed content (products, site settings) from Firestore before the
 * page scripts run, and sends booking / enquiry forms to Firestore.
 *
 * The page scripts (catalog.js, shop.js, main.js) read their data from localStorage
 * (rri_admin_products, rri_admin_settings), so this loader fills those keys from Firestore
 * and then runs the scripts listed in its data-then attribute, in order.
 * A recent cache runs the scripts straight away and refreshes in the background; if
 * Firestore is slow or unreachable the scripts still run, on the cached or built-in data.
 */
(function () {
  'use strict';

  var cfg = window.RRI_FIREBASE;
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + cfg.projectId + '/databases/(default)/documents';
  var CACHE_AT = 'rri_cloud_cached_at';
  var FRESH_MS = 5 * 60 * 1000;
  var WAIT_MS = 2500;

  // ---------- Firestore REST value <-> JS ----------
  function decode(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
    if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
    return null;
  }

  function decodeFields(fields) {
    var out = {};
    Object.keys(fields).forEach(function (k) { out[k] = decode(fields[k]); });
    return out;
  }

  function encode(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
    if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } };
    return { stringValue: String(v) };
  }

  function encodeFields(obj) {
    var out = {};
    Object.keys(obj).forEach(function (k) { out[k] = encode(obj[k]); });
    return out;
  }

  // ---------- Reads ----------
  function getJSON(url) {
    return fetch(url).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('Firestore ' + r.status);
      return r.json();
    });
  }

  function fetchContent() {
    return Promise.all([
      getJSON(BASE + '/products?pageSize=300&key=' + cfg.apiKey),
      getJSON(BASE + '/site/settings?key=' + cfg.apiKey)
    ]).then(function (res) {
      var products = ((res[0] && res[0].documents) || []).map(function (d) {
        var p = decodeFields(d.fields || {});
        p.id = p.id || d.name.split('/').pop();
        return p;
      }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      var settings = res[1] ? decodeFields(res[1].fields || {}) : null;
      try {
        // Only replace cached products once the admin has published some, so an empty
        // database never blanks the shop
        if (products.length) localStorage.setItem('rri_admin_products', JSON.stringify(products));
        if (settings) localStorage.setItem('rri_admin_settings', JSON.stringify(settings));
        localStorage.setItem(CACHE_AT, String(Date.now()));
      } catch (e) {}
    });
  }

  // ---------- Writes (public forms) ----------
  function submit(collection, data) {
    return fetch(BASE + '/' + collection + '?key=' + cfg.apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: encodeFields(data) })
    }).then(function (r) {
      if (!r.ok) throw new Error('Could not send (' + r.status + ')');
      return r.json();
    });
  }

  window.RRI_DATA = { submit: submit, refresh: fetchContent };

  // ---------- Run the page scripts ----------
  var me = document.currentScript;
  var scripts = ((me && me.getAttribute('data-then')) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  var started = false;

  function runScripts() {
    if (started) return;
    started = true;
    scripts.forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false; // keep catalog -> shop -> main order
      document.body.appendChild(s);
    });
  }

  var cachedAt = 0;
  try { cachedAt = Number(localStorage.getItem(CACHE_AT)) || 0; } catch (e) {}

  if (Date.now() - cachedAt < FRESH_MS) {
    runScripts();
    fetchContent().catch(function () {});
  } else {
    setTimeout(runScripts, WAIT_MS);
    fetchContent().catch(function (e) { console.warn('Content could not be loaded from Firestore', e); }).then(runScripts);
  }
})();
