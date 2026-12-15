'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { clientAuth, firebaseReady } from '@/lib/firebaseClient';
import { tr, pick, bnum } from '@/lib/i18n';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export default function Providers({ children }) {
  const [lang, setLangState] = useState('bn');
  const [theme, setThemeState] = useState('system');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(!firebaseReady);
  const [q, setQ] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [ads, setAds] = useState({});

  // Remembered language and theme.
  useEffect(() => {
    try {
      const l = localStorage.getItem('nx-lang');
      const t = localStorage.getItem('nx-theme');
      if (l === 'bn' || l === 'en') setLangState(l);
      if (t === 'light' || t === 'dark' || t === 'system') setThemeState(t);
    } catch {}
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    root.setAttribute('lang', lang);
  }, [theme, lang]);

  const setLang = useCallback((l) => {
    setLangState(l);
    try { localStorage.setItem('nx-lang', l); } catch {}
  }, []);
  const setTheme = useCallback((t) => {
    setThemeState(t);
    try { localStorage.setItem('nx-theme', t); } catch {}
  }, []);

  // Follow Firebase sign-in state, then load the role and plan from the server.
  useEffect(() => {
    if (!firebaseReady) return undefined;
    return onAuthStateChanged(clientAuth(), async (u) => {
      setUser(u);
      if (!u) {
        setProfile(null);
        setReady(true);
        return;
      }
      try {
        const token = await u.getIdToken();
        const res = await fetch('/api/me', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
        });
        setProfile(res.ok ? await res.json() : null);
      } catch {
        setProfile(null);
      }
      setReady(true);
    });
  }, []);

  // Ad placements switched on by an admin. Empty until an admin adds some.
  useEffect(() => {
    let alive = true;
    fetch('/api/ads')
      .then((r) => (r.ok ? r.json() : { ads: {} }))
      .then((d) => { if (alive && d?.ads) setAds(d.ads); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const getToken = useCallback(async () => (user ? user.getIdToken() : null), [user]);
  const logout = useCallback(() => signOut(clientAuth()), []);
  const t = useCallback((k) => tr(k, lang), [lang]);
  const L = useCallback((pair) => pick(pair, lang), [lang]);
  const n = useCallback((x) => bnum(x, lang), [lang]);

  const value = useMemo(
    () => ({
      lang, setLang, theme, setTheme, user, profile, ready, getToken, logout,
      t, L, n, q, setQ, menuOpen, setMenuOpen, ads, firebaseReady,
    }),
    [lang, setLang, theme, setTheme, user, profile, ready, getToken, logout, t, L, n, q, menuOpen, ads]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
