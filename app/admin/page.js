'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { PageHead, Chip, SignInPrompt } from '@/components/ui';
import Icon from '@/components/Icon';
import UsersManager from '@/components/UsersManager';
import AdsManager from '@/components/AdsManager';
import AdminSetup from '@/components/AdminSetup';
import { ADMIN } from '@/lib/data';

const SECTION_STATE = {
  s_users: ['st_live', 'ok'],
  s_ads: ['st_live', 'ok'],
  s_aiapi: ['st_partial', ''],
};

export default function AdminPage() {
  const { t, user, profile, ready } = useApp();
  const [tab, setTab] = useState('users');

  if (!ready) return <p>{t('loading')}</p>;
  if (!user) return <SignInPrompt />;
  if (profile?.role !== 'admin') {
    return (
      <>
        <PageHead icon="shield" title={t('admin_title')} />
        <AdminSetup />
      </>
    );
  }

  return (
    <>
      <PageHead icon="shield" title={t('admin_title')} />
      <div className="tabs" role="tablist">
        {['users', 'ads', 'sections'].map((k) => (
          <button key={k} type="button" role="tab" className="pill" aria-pressed={tab === k} onClick={() => setTab(k)}>
            {t(`tab_${k}`)}
          </button>
        ))}
      </div>
      {tab === 'users' && <UsersManager />}
      {tab === 'ads' && <AdsManager />}
      {tab === 'sections' && (
        <div className="cards">
          {ADMIN.map((a) => {
            const [key, tone] = SECTION_STATE[a.k] || ['st_planned', 'mute'];
            return (
              <div key={a.k} className="card tcard">
                <span className="ti"><Icon id={a.i} /></span>
                <div><h3>{t(a.k)}</h3></div>
                <Chip k={key} tone={tone} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
