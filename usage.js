// Daily usage counter, one Firestore document per user per day: usage/{uid}_{YYYY-MM-DD}.
// The date is in UTC, so the count resets at 06:00 in Bangladesh.

export function usageId(uid, nowMs) {
  return `${uid}_${new Date(nowMs).toISOString().slice(0, 10)}`;
}

// Adds one use if the user is under the limit. Returns { ok, used, limit }.
export async function consume(db, uid, limit, nowMs = Date.now()) {
  const ref = db.collection('usage').doc(usageId(uid, nowMs));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const used = snap.exists ? Number(snap.data().count) || 0 : 0;
    if (used >= limit) return { ok: false, used, limit };
    tx.set(ref, { uid, count: used + 1 });
    return { ok: true, used: used + 1, limit };
  });
}

// Gives one use back, for example when the AI call failed.
export async function refund(db, uid, nowMs = Date.now()) {
  const ref = db.collection('usage').doc(usageId(uid, nowMs));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const used = snap.exists ? Number(snap.data().count) || 0 : 0;
    tx.set(ref, { uid, count: Math.max(0, used - 1) });
  });
}
