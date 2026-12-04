/**
 * Firebase web config for the "revikaraj-rathore-india" project.
 * These values identify the project; they are not secrets. Access is controlled
 * by firestore.rules (public read of products/site, admin-only writes).
 */
window.RRI_FIREBASE = {
  apiKey: 'AIzaSyAiiseI9Xj1Q6ck3kDreuQvzbSzyomR-D8',
  authDomain: 'revikaraj-rathore-india.firebaseapp.com',
  projectId: 'revikaraj-rathore-india',
  storageBucket: 'revikaraj-rathore-india.firebasestorage.app',
  messagingSenderId: '62030401398',
  appId: '1:62030401398:web:44845abd3ff07ee27b3457'
};

/**
 * Cloudinary account for product photos uploaded in the admin panel (free plan).
 * uploadPreset must be an *unsigned* preset limited to the rri-products folder and image formats.
 * Leave cloudName empty to keep photos inside Firestore instead.
 */
window.RRI_CLOUDINARY = {
  cloudName: '',
  uploadPreset: ''
};
