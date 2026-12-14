export const ROLES = ['user', 'editor', 'admin'];
export const PLANS = ['free', 'vip', 'business_pro', 'enterprise'];

// What each role may do. Admin may do everything.
const PERMISSIONS = {
  admin: ['*'],
  editor: ['blog:manage', 'downloads:manage'],
  user: [],
};

export function can(user, permission) {
  if (!user) return false;
  const list = PERMISSIONS[user.role] || [];
  return list.includes('*') || list.includes(permission);
}

// Default AI requests per day for each plan. An admin can override these
// by creating the Firestore document config/limits, for example {"free": 5, "vip": 200}.
export const DEFAULT_DAILY_LIMITS = {
  free: 10,
  vip: 100,
  business_pro: 500,
  enterprise: 2000,
};

export function dailyLimit(plan, overrides) {
  const o = overrides && Number.isInteger(overrides[plan]) && overrides[plan] >= 0 ? overrides[plan] : null;
  if (o !== null) return o;
  return DEFAULT_DAILY_LIMITS[plan] ?? DEFAULT_DAILY_LIMITS.free;
}
