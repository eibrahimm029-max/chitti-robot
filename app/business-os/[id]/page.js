'use client';

import { useParams } from 'next/navigation';
import { useApp } from '@/components/Providers';
import { PageHead, Chip, Crumb } from '@/components/ui';
import Icon from '@/components/Icon';
import { BOS } from '@/lib/data';

export default function BusinessModulePage() {
  const { t, L } = useApp();
  const params = useParams() || {};
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const m = BOS.find((x) => x.id === id);

  if (!m) {
    return (
      <>
        <Crumb href="/business-os" label={t('bos_title')} />
        <div className="empty-box">{t('no_match')}</div>
      </>
    );
  }

  return (
    <>
      <Crumb href="/business-os" label={t('bos_title')} />
      <PageHead icon={m.i} title={L(m.n)} lead={L(m.d)}>
        <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Chip k="st_planned" tone="mute" />
        </div>
      </PageHead>
      {m.ask ? (
        <div className="vgrid">
          <div className="card form">
            <label className="l" htmlFor="bos-q">
              {t('ask_ph')}
              <textarea id="bos-q" className="fld" placeholder={t('ask_ph')} disabled />
            </label>
            <button type="button" className="btn btn-p" disabled style={{ width: 'max-content' }}>{t('generate')}</button>
            <div className="out">{t('out_empty')}</div>
          </div>
          <div className="card status">
            <h4><Icon id="key" />{t('not_conn')}</h4>
            <p>{t('ask_note')}</p>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
            <button type="button" className="btn btn-p btn-sm" disabled>{t('add_rec')}</button>
          </div>
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>{m.c.map((c) => <th key={c[0]}>{L(c)}</th>)}</tr>
              </thead>
              <tbody>
                <tr><td className="empty" colSpan={m.c.length}>{t('no_records')}</td></tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
