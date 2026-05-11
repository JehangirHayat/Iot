const admin = require('firebase-admin');

if (!admin.apps.length) {
  try {
    if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
      throw new Error("Missing FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY in Environment Variables.");
    }
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        // Replace escaped newlines for Vercel/Railway env variables
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
    console.log('Firebase Admin Initialized successfully.');
  } catch (error) {
    console.error('\n❌ CRITICAL ERROR INITIALIZING FIREBASE ❌');
    console.error(error.message);
    console.error('Please make sure you have added the Firebase environment variables in your Railway Project Settings -> Variables.\n');
    process.exit(1); // Stop the server explicitly so Railway marks it as crashed with a clear reason
  }
}

const db = admin.apps.length > 0 ? admin.firestore() : null;

module.exports = { admin, db };
