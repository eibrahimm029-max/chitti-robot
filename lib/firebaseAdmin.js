import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

// SERVER ONLY. Never import this file from a component with 'use client'.

function adminApp() {
  const existing = getApps();
  if (existing.length) return existing[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not set');
  return initializeApp({ credential: cert(JSON.parse(raw)) });
}

export function getDb() {
  return getFirestore(adminApp());
}

export function getDeps() {
  const app = adminApp();
  const db = getFirestore(app);
  return {
    db,
    verifyIdToken: (token) => getAuth(app).verifyIdToken(token),
    getProfile: async (uid) => {
      const snap = await db.collection('users').doc(uid).get();
      return snap.exists ? snap.data() : null;
    },
    createProfile: (uid, data) => db.collection('users').doc(uid).set(data),
  };
}

export function isConfigured() {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
}
