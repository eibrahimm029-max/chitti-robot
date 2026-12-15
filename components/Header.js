'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { useApp } from './Providers';

const NAV = [
  ['/', 'nav_home'],
  ['/dashboard', 'nav_dash'],
  ['/ai-tools', 'nav_tools'],
  ['/business-os', 'nav_bos'],
  ['/download-center', 'nav_dl'],
  ['/vip', 'nav_vip'],
  ['/blog', 'nav_blog'],
];

export function isActive(path, href) {
  if (href === '/') return path === '/';
  if (href === '/ai-tools') return path.startsWith('/ai-tools') || path.startsWith('/tool/');
  return path === href || path.startsWith(href + '/');
}

export default function Header() {
  const { t, lang, setLang, theme, setTheme, user, profile, logout, setMenuOpen } = useApp();
  const path = usePathname() || '/';
  const [pop, setPop] = useState(null);
  const [dark, setDark] = useState(false);

  // Which icon to show on the theme button follows the real theme.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const calc = () => setDark(theme === 'dark' || (theme === 'system' && mq.matches));
    calc();
    if (mq.addEventListener) mq.addEventListener('change', calc);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', calc); };
  }, [theme]);

  useEffect(() => { setPop(null); }, [path]);

  useEffect(() => {
    const close = (e) => { if (!e.target.closest('.pw')) setPop(null); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const toggle = (name) => setPop((p) => (p === name ? null : name));

  return (
    <header className="hdr">
      <div className="wrap">
        <div className="row">
          <Link className="logo" href="/" aria-label="NEXORA AI">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="9" fill="url(#lg)" />
              <path d="M9.5 23V9.5L22.5 22.5V9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="7.5" r="1.7" fill="#fff" />
            </svg>
            <span className="wm">NEXORA <b>AI</b></span>
          </Link>
          <nav className="nav" aria-label="Main">
            {NAV.map(([href, key]) => (
              <Link key={href} href={href} aria-current={isActive(path, href) ? 'page' : undefined}>{t(key)}</Link>
            ))}
          </nav>
          <div className="acts">
            <select className="langsel" aria-label={t('lang')} value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
            <button type="button" className="ibtn" aria-label={t('theme_toggle')} onClick={() => setTheme(dark ? 'light' : 'dark')}>
              <Icon id={dark ? 'sun' : 'moon'} />
            </button>
            <div className="pw">
              <button type="button" className="ibtn" aria-label={t('notif')} aria-expanded={pop === 'bell'} onClick={() => toggle('bell')}>
                <Icon id="bell" />
              </button>
              {pop === 'bell' && (
                <div className="pop" role="dialog">
                  <h4>{t('notif')}</h4>
                  <p>{t('no_notif')}</p>
                </div>
              )}
            </div>
            <div className="pw">
              <button type="button" className="ibtn" aria-label={t('profile')} aria-expanded={pop === 'user'} onClick={() => toggle('user')}>
                <Icon id="user" />
              </button>
              {pop === 'user' && (
                <div className="pop" role="dialog">
                  <h4>{t('profile')}</h4>
                  {user ? (
                    <>
                      <p>{t('signed_as')}<br /><b>{profile?.name || user.email}</b><br />{user.email}</p>
                      <Link className="more" href="/preferences">{t('nav_prefs')}<Icon id="arrow" /></Link>
                      <button type="button" className="btn btn-sm" onClick={logout}>{t('logout')}</button>
                    </>
                  ) : (
                    <>
                      <p>{t('not_in_msg')}</p>
                      <Link className="btn btn-p btn-sm" href="/login">{t('login')}</Link>
                      <Link className="btn btn-sm" href="/login?mode=signup">{t('signup')}</Link>
                    </>
                  )}
                </div>
              )}
            </div>
            {!user && (
              <span className="authd">
                <Link className="btn btn-sm" href="/login">{t('login')}</Link>
                <Link className="btn btn-p btn-sm" href="/login?mode=signup">{t('signup')}</Link>
              </span>
            )}
            <button type="button" className="ibtn menu-btn" aria-label={t('menu')} onClick={() => setMenuOpen(true)}>
              <Icon id="menu" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
