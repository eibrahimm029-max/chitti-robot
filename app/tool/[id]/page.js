'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useApp } from '@/components/Providers';
import { PageHead, Chip, Crumb, Notice } from '@/components/ui';
import Icon from '@/components/Icon';
import Assistant from '@/components/Assistant';
import { TOOLS } from '@/lib/data';

export default function ToolPage() {
  const { t, L } = useApp();
  const params = useParams() || {};
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const tool = TOOLS.find((x) => x.id === id);

  if (!tool) {
    return (
      <>
        <Crumb href="/ai-tools" label={t('tools_title')} />
        <div className="empty-box">{t('no_match')}</div>
      </>
    );
  }
  if (tool.id === 'assistant') return <Assistant />;

  // Tools not connected yet: the page is ready, the button is off, and it says why.
  return (
    <>
      <Crumb href="/ai-tools" label={t('tools_title')} />
      <PageHead icon={tool.i} title={L(tool.n)} lead={L(tool.d)}>
        <div style={{ marginTop: 8 }}><Chip k="st_api" tone="warn" /></div>
      </PageHead>
      {tool.href ? (
        <Notice>
          <Link href="/video-studio"><b>{t('vid_title')}</b></Link>
        </Notice>
      ) : null}
      <div className="vgrid" style={{ marginTop: 14 }}>
        <div className="card form">
          <label className="l" htmlFor="tp-in">
            {t('tool_ph')}
            <textarea id="tp-in" className="fld" placeholder={t('tool_ph')} disabled />
          </label>
          <button type="button" className="btn btn-p" disabled style={{ width: 'max-content' }}>{t('generate')}</button>
          <div>
            <h4 style={{ fontSize: 13, marginBottom: 8 }}>{t('output')}</h4>
            <div className="out">{t('out_empty')}</div>
          </div>
        </div>
        <div className="card status">
          <h4><Icon id="key" />{t('not_conn')}</h4>
          <p>{t('not_conn_body')}</p>
        </div>
      </div>
    </>
  );
}
