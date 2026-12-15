'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { Tiles } from './ui';
import { useApp } from './Providers';
import { isActive } from './Header';

const SHEET = [
  { href: '/', i: 'home', n: ['Home', 'হোম'] },
  { href: '/dashboard', i: 'grid', n: ['Dashboard', 'ড্যাশবোর্ড'] },
  { href: '/ai-tools', i: 'sparkles', n: ['AI Tools', 'এআই টুলস'] },
  { href: '/business-os', i: 'briefcase', n: ['Business OS', 'বিজনেস ওএস'] },
  { href: '/video-studio', i: 'video', n: ['Video Studio', 'ভিডিও স্টুডিও'] },
  { href: '/download-center', i: 'download', n: ['Downloads', 'ডাউনলোড'] },
  { href: '/vip', i: 'crown', n: ['VIP', 'ভিআইপি'] },
  { href: '/blog', i: 'book', n: ['Blog', 'ব্লগ'] },
  { href: '/admin', i: 'shield', n: ['Admin Panel', 'অ্যাডমিন প্যানেল'] },
  { href: '/preferences', i: 'sliders', n: ['Settings', 'সেটিংস'] },
];

const BAR = [
  ['/', 'home', 'b_home'],
  ['/ai-tools', 'sparkles', 'b_tools'],
  ['/dashboard', 'grid', 'b_dash', 'mid'],
  ['/business-os', 'briefcase', 'b_biz'],
];

export default function MobileNav() {
  const { t, user, logout, menuOpen, setMenuOpen } = useApp();
  const path = usePathname() || '/';

  useEffect(() => { setMenuOpen(false); }, [path, setMenuOpen]);

  return (
    <>
      <nav className="bnav" aria-label="Mobile">
        {BAR.map(([href, icon, key, cls]) => (
          <Link key={href} href={href} className={cls || ''} aria-current={isActive(path, href) ? 'page' : undefined}>
            <Icon id={icon} />
            <span>{t(key)}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setMenuOpen(true)}>
          <Icon id="menu" />
          <span>{t('b_more')}</span>
        </button>
      </nav>
      {menuOpen && (
        <div className="sheet" onClick={(e) => { if (e.target === e.currentTarget) setMenuOpen(false); }}>
          <div className="panel" role="dialog" aria-label={t('menu')}>
            <div className="ph">
              <b>{t('menu')}</b>
              <button type="button" className="ibtn" aria-label={t('close')} onClick={() => setMenuOpen(false)}>
                <Icon id="x" />
              </button>
            </div>
            <Tiles items={SHEET} />
            <div className="auth">
              {user ? (
                <button type="button" className="btn" onClick={logout}>{t('logout')}</button>
              ) : (
                <>
                  <Link className="btn btn-p" href="/login">{t('login')}</Link>
                  <Link className="btn" href="/login?mode=signup">{t('signup')}</Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
