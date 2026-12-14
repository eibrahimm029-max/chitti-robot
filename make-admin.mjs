// Makes an existing user an admin. This is the only way to create the first admin.
// The person must sign up on the site first so their profile exists.
//
// Usage (run from the project folder, after npm install):
//   FIREBASE_SERVICE_ACCOUNT_JSON='{"type":...}' node scripts/make-admin.mjs you@example.com
// or put the value in .env.local and run:
//   node --env-file=.env.local scripts/make-admin.mjs you@example.com
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const email = (process.argv[2] || '').trim().toLowerCase();
const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!email || !raw) {
  console.error('Usage: node --env-file=.env.local scripts/make-admin.mjs <email>');
  console.error('FIREBASE_SERVICE_ACCOUNT_JSON must be set.');
  process.exit(1);
}

const db = getFirestore(initializeApp({ credential: cert(JSON.parse(raw)) }));
const snap = await db.collection('users').where('email', '==', email).limit(1).get();
if (snap.empty) {
  console.error(`No profile for ${email}. Sign up on the site first, then run this again.`);
  process.exit(1);
}
await snap.docs[0].ref.update({ role: 'admin' });
console.log(`${email} is now admin.`);
