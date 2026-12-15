'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { PageHead } from '@/components/ui';
import Icon from '@/components/Icon';
import AdSlot from '@/components/AdSlot';
import { DLC } from '@/lib/data';

export default function DownloadCenterPage() {
  const { t, L } = useApp();
  const [filter, setFilter] = useState('all');
  return (
    <>
      <PageHead icon="download" title={t('dl_title')} lead={t('dl_lead')} />
      <AdSlot slot="downloads" />
      <div className="pills" style={{ marginBottom: 14 }}>
        {['all', 'free', 'vip'].map((k) => (
          <button key={k} type="button" className="pill" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {t(`f_${k}`)}
          </button>
        ))}
      </div>
      <div className="dl-tiles">
        {DLC.map((d) => (
          <div key={d.n[0]} className="tile">
            <span className="ti"><Icon id={d.i} /></span>
            <span className="tl">{L(d.n)}</span>
            <small style={{ color: 'var(--muted)', fontSize: 11 }}>{t('files0')}</small>
          </div>
        ))}
      </div>
      <div className="empty-box" style={{ marginTop: 14 }}>{t('dl_empty')}</div>
    </>
  );
}
