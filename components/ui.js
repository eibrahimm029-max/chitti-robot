'use client';

import Link from 'next/link';
import Icon from './Icon';
import { useApp } from './Providers';
import { toPath, toolHref } from '@/lib/paths';

export function Chip({ k, tone = '' }) {
  const { t } = useApp();
  return <span className={tone ? `chip ${tone}` : 'chip'}>{t(k)}</span>;
}

// Grid of icon tiles with the label under each icon. items: { h|href, i, n:[en,bn] }
export function Tiles({ items, big = false }) {
  const { L } = useApp();
  return (
    <div className={big ? 'tiles big' : 'tiles'}>
      {items.map((x) => (
        <Link key={x.h || x.href} className="tile" href={x.href || toPath(x.h)}>
          <span className="ti"><Icon id={x.i} /></span>
          <span className="tl">{L(x.n)}</span>
        </Link>
      ))}
    </div>
  );
}

export function PageHead({ icon, title, lead, children }) {
  return (
    <div className="pagehead">
      <span className="ti"><Icon id={icon} /></span>
      <div>
        <h1>{title}</h1>
        {lead ? <p>{lead}</p> : null}
        {children}
      </div>
    </div>
  );
}

export function SectionHead({ title, href }) {
  const { t } = useApp();
  return (
    <div className="sec-h">
      <h2>{title}</h2>
      {href ? (
        <Link className="more" href={href}>{t('viewall')}<Icon id="arrow" /></Link>
      ) : null}
    </div>
  );
}

export function Crumb({ href, label }) {
  return (
    <Link className="crumb" href={href}>
      <Icon id="arrow" />{label}
    </Link>
  );
}

export function ToolCard({ tool }) {
  const { L } = useApp();
  const live = tool.id === 'assistant';
  return (
    <Link className="card tcard" href={toolHref(tool)}>
      <span className="ti"><Icon id={tool.i} /></span>
      <div>
        <h3>{L(tool.n)}</h3>
        <p>{L(tool.d)}</p>
      </div>
      {live ? <Chip k="st_live" tone="ok" /> : <Chip k="st_api" tone="warn" />}
    </Link>
  );
}

export function Notice({ children, icon = 'info' }) {
  return (
    <div className="note">
      <Icon id={icon} />
      <span>{children}</span>
    </div>
  );
}

export function SignInPrompt() {
  const { t } = useApp();
  return (
    <Notice>
      {t('need_login')} <Link href="/login"><b>{t('login')}</b></Link>
    </Notice>
  );
}
