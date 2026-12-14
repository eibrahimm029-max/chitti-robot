import { DESIGN_STRINGS } from './data.js';

// Strings added for the working app. They override the design text when a key repeats.
// Each value is [English, Bangla].
const APP_STRINGS = {
  phase: [
    'Early version. Sign-in, the AI Assistant and the Admin Panel work. The other modules are added one by one.',
    'প্রাথমিক সংস্করণ। সাইন-ইন, এআই অ্যাসিস্ট্যান্ট ও অ্যাডমিন প্যানেল কাজ করছে। বাকি মডিউল একটি একটি করে যোগ হবে।',
  ],
  logout: ['Log out', 'লগ আউট'],
  loading: ['Loading…', 'লোড হচ্ছে…'],
  need_login: ['Please sign in to use this page.', 'এই পেজ ব্যবহার করতে সাইন ইন করুন।'],
  forbidden: ['You do not have access to this page.', 'এই পেজে আপনার অ্যাক্সেস নেই।'],
  setup_missing: [
    'Sign-in is not configured on this site yet.',
    'এই সাইটে সাইন-ইন এখনো কনফিগার করা হয়নি।',
  ],
  st_live: ['Live', 'চালু'],
  st_partial: ['In progress', 'চলছে'],
  st_done: ['Done', 'সম্পন্ন'],
  soon: ['Coming soon', 'শীঘ্রই আসছে'],
  ai_ph: ['Ask anything, in Bangla or English', 'বাংলা বা ইংরেজিতে যা খুশি জিজ্ঞেস করুন'],
  ai_send: ['Send', 'পাঠান'],
  ai_left: ['Requests left today', 'আজ বাকি অনুরোধ'],
  role: ['Role', 'ভূমিকা'],
  plan: ['Plan', 'প্ল্যান'],
  disabled: ['Disabled', 'নিষ্ক্রিয়'],
  save: ['Save', 'সেভ'],
  saved: ['Saved', 'সেভ হয়েছে'],
  tab_users: ['Users', 'ইউজার'],
  tab_ads: ['Ads', 'বিজ্ঞাপন'],
  tab_sections: ['Sections', 'সেকশন'],
  err_generic: ['Something went wrong. Try again.', 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।'],
  err_not_configured: ['This feature is not set up on the server yet.', 'এই ফিচার সার্ভারে এখনো চালু করা হয়নি।'],
  err_limit: ['You have used all your requests for today.', 'আজকের সব অনুরোধ ব্যবহার হয়ে গেছে।'],
  err_credentials: ['Wrong email or password.', 'ইমেইল বা পাসওয়ার্ড ভুল।'],
  err_email_used: ['This email is already registered.', 'এই ইমেইল আগেই নিবন্ধিত।'],
  err_weak: ['Password must be at least 8 characters.', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'],
  current_plan: ['Your current plan', 'আপনার বর্তমান প্ল্যান'],
  not_subscribed: ['Not subscribed', 'সাবস্ক্রাইব করা নেই'],
  ad_type: ['Type', 'ধরন'],
  ad_none: ['Off', 'বন্ধ'],
  ad_adsense: ['Google AdSense', 'গুগল অ্যাডসেন্স'],
  ad_sponsor: ['Sponsor banner', 'স্পনসর ব্যানার'],
  ad_client: ['Publisher ID (ca-pub-…)', 'পাবলিশার আইডি (ca-pub-…)'],
  ad_slotid: ['Ad unit ID (digits)', 'অ্যাড ইউনিট আইডি (সংখ্যা)'],
  ad_image: ['Banner image address (https)', 'ব্যানার ছবির ঠিকানা (https)'],
  ad_link: ['Link address (https)', 'লিংকের ঠিকানা (https)'],
  ad_alt: ['Banner description', 'ব্যানারের বর্ণনা'],
  ad_invalid: ['Check the values. Addresses must start with https.', 'মানগুলো দেখুন। ঠিকানা https দিয়ে শুরু হতে হবে।'],
  ad_admin_only: ['Reserved ad space. Only admins see this box.', 'বিজ্ঞাপনের সংরক্ষিত জায়গা। শুধু অ্যাডমিন এই বক্স দেখেন।'],
  setup_title: ['First-time admin setup', 'প্রথমবার অ্যাডমিন সেটআপ'],
  setup_body: [
    'If this is a new site, enter the setup key from your server settings to become the first admin. It stops working once an admin exists.',
    'সাইট নতুন হলে সার্ভার সেটিংসের সেটআপ কী দিন, আপনি প্রথম অ্যাডমিন হবেন। অ্যাডমিন থাকলে এটি আর কাজ করে না।',
  ],
  setup_key: ['Setup key', 'সেটআপ কী'],
  setup_btn: ['Become admin', 'অ্যাডমিন হোন'],
  setup_done: ['Done. Reload the page.', 'হয়ে গেছে। পেজটি রিলোড করুন।'],
  setup_wrong: ['Wrong key.', 'কী ভুল।'],
  setup_exists: ['An admin already exists.', 'অ্যাডমিন আগেই আছে।'],
  setup_off: ['Setup is not enabled on the server.', 'সার্ভারে সেটআপ চালু নেই।'],
  reset_pw: ['Send password reset email', 'পাসওয়ার্ড রিসেটের ইমেইল পাঠান'],
  reset_sent: ['Email sent. Check your inbox.', 'ইমেইল পাঠানো হয়েছে। ইনবক্স দেখুন।'],
  signed_as: ['Signed in as', 'সাইন ইন করা আছে'],
  need_signin_short: ['Sign in to see this.', 'দেখতে সাইন ইন করুন।'],
};

export const STRINGS = { ...DESIGN_STRINGS, ...APP_STRINGS };

export function tr(key, lang) {
  const v = STRINGS[key];
  return v ? v[lang === 'bn' ? 1 : 0] : key;
}

export function pick(pair, lang) {
  return pair[lang === 'bn' ? 1 : 0];
}

export function bnum(n, lang) {
  const s = String(n);
  return lang === 'bn' ? s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : s;
}
