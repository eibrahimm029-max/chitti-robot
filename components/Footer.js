'use client';

import Link from 'next/link';
import { useApp } from './Providers';
import AdSlot from './AdSlot';

const LINKS = [
  ['/', 'nav_home'],
  ['/ai-tools', 'nav_tools'],
  ['/business-os', 'nav_bos'],
  ['/download-center', 'nav_dl'],
  ['/vip', 'nav_vip'],
  ['/blog', 'nav_blog'],
];

export default function Footer() {
  const { t } = useApp();
  return (
    <footer className="ftr">
      <div className="wrap">
        <AdSlot slot="footer" />
        <div className="frow">
          <div>
            <Link className="logo" href="/"><span>NEXORA <b>AI</b></span></Link>
            <p className="tg">{t('tagline')}</p>
          </div>
          <div className="links">
            {LINKS.map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>)}
          </div>
        </div>
        <p className="copy">© NEXORA AI</p>
      </div>
    </footer>
  );
}
