'use client';

import Link from 'next/link';
import { useApp } from '@/components/Providers';
import { PageHead, Tiles, SectionHead, Chip } from '@/components/ui';
import Icon from '@/components/Icon';
import { DASH, ROAD } from '@/lib/data';

// Status of each roadmap step, in the same order as ROAD.
const STATE = ['st_done', 'st_done', 'st_planned', 'st_partial', 'st_planned', 'st_planned', 'st_planned', 'st_partial'];
const TONE = { st_done: 'ok', st_partial: '', st_planned: 'mute' };

export default function DashboardPage() {
  const { t, L, n, user, profile } = useApp();
  return (
    <>
      <PageHead icon="grid" title={t('dash_title')} lead={t('dash_lead')} />
      <div className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
        <span className="ti"><Icon id="user" /></span>
        <div style={{ flex: 1, minWidth: 160 }}>
          <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{t('acct')}</h3>
          <p className="lead" style={{ fontSize: 13 }}>
            {user ? `${profile?.name || user.email} · ${profile?.plan || ''}` : t('not_signed')}
          </p>
        </div>
        {!user && (
          <>
            <Link className="btn btn-p btn-sm" href="/login">{t('login')}</Link>
            <Link className="btn btn-sm" href="/login?mode=signup">{t('signup')}</Link>
          </>
        )}
      </div>
      <Tiles items={DASH} big />
      <p className="lead" style={{ marginTop: 12, fontSize: 12 }}>{t('legend')}</p>
      <section className="sec">
        <SectionHead title={t('roadmap')} />
        <ol className="road">
          {ROAD.map((r, i) => (
            <li key={r[0]} className={STATE[i] === 'st_done' ? 'done' : ''}>
              <span className="n">{n(i + 1)}</span>
              <span className="t">{L(r)}</span>
              <Chip k={STATE[i]} tone={TONE[STATE[i]]} />
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
