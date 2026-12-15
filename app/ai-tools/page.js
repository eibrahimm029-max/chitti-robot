'use client';

import { Fragment } from 'react';
import { useApp } from '@/components/Providers';
import { PageHead, ToolCard } from '@/components/ui';
import Icon from '@/components/Icon';
import AdSlot from '@/components/AdSlot';
import { TOOLS } from '@/lib/data';

export default function AiToolsPage() {
  const { t, q, setQ } = useApp();
  const needle = q.trim().toLowerCase();
  const items = TOOLS.filter((x) => !needle || `${x.n.join(' ')} ${x.d.join(' ')}`.toLowerCase().includes(needle));

  return (
    <>
      <PageHead icon="sparkles" title={t('tools_title')} lead={t('tools_lead')} />
      <form className="search" role="search" onSubmit={(e) => e.preventDefault()}
        style={{ margin: '0 0 16px', background: 'var(--surface)', borderColor: 'var(--line)', maxWidth: 'none' }}>
        <label htmlFor="toolq" className="sr-only">{t('search_ph')}</label>
        <input id="toolq" type="search" style={{ color: 'var(--fg)' }} placeholder={t('search_ph')}
          value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        <span style={{ padding: '0 10px', color: 'var(--muted)' }}><Icon id="search" /></span>
      </form>
      <div className="cards">
        {items.length === 0 && <div className="empty-box span">{t('no_match')}</div>}
        {items.map((x, i) => (
          <Fragment key={x.id}>
            {i === 4 && <AdSlot slot="tools-directory" className="span" />}
            <ToolCard tool={x} />
          </Fragment>
        ))}
        {items.length > 0 && items.length <= 4 && <AdSlot slot="tools-directory" className="span" />}
      </div>
    </>
  );
}
