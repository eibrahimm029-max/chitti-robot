'use client';

import { useCallback, useEffect, useState } from 'react';
import { useApp } from './Providers';
import { ADS } from '@/lib/data';

const EMPTY = { type: 'none', adsenseClient: '', adsenseSlot: '', imageUrl: '', linkUrl: '', alt: '' };

// Admin screen to switch each reserved ad placement to AdSense, a direct sponsor banner, or off.
export default function AdsManager() {
  const { t, L, getToken } = useApp();
  const [rows, setRows] = useState(() => Object.fromEntries(ADS.map((a) => [a.id, { ...EMPTY }])));
  const [msg, setMsg] = useState({});

  const load = useCallback(async () => {
    const token = await getToken();
    const res = await fetch('/api/admin/ads', { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return;
    const { ads } = await res.json();
    setRows((cur) => {
      const next = { ...cur };
      for (const id of Object.keys(ads || {})) next[id] = { ...EMPTY, ...ads[id] };
      return next;
    });
  }, [getToken]);

  useEffect(() => { load(); }, [load]);

  const edit = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));

  async function save(id) {
    setMsg((m) => ({ ...m, [id]: '' }));
    const token = await getToken();
    const res = await fetch('/api/admin/ads', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ slot: id, ...rows[id] }),
    });
    const text = res.ok ? t('saved') : res.status === 400 ? t('ad_invalid') : t('err_generic');
    setMsg((m) => ({ ...m, [id]: text }));
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <p className="lead" style={{ fontSize: 13 }}>{t('ads_rule')}</p>
      {ADS.map((a) => {
        const r = rows[a.id];
        return (
          <div className="card form" key={a.id}>
            <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{L(a.n)}</h3>
            <label className="l" htmlFor={`type-${a.id}`}>
              {t('ad_type')}
              <select id={`type-${a.id}`} className="fld" value={r.type} onChange={(e) => edit(a.id, { type: e.target.value })}>
                <option value="none">{t('ad_none')}</option>
                <option value="adsense">{t('ad_adsense')}</option>
                <option value="sponsor">{t('ad_sponsor')}</option>
              </select>
            </label>
            {r.type === 'adsense' && (
              <div className="two">
                <label className="l" htmlFor={`cl-${a.id}`}>
                  {t('ad_client')}
                  <input id={`cl-${a.id}`} className="fld" value={r.adsenseClient} onChange={(e) => edit(a.id, { adsenseClient: e.target.value })} placeholder="ca-pub-1234567890123456" />
                </label>
                <label className="l" htmlFor={`un-${a.id}`}>
                  {t('ad_slotid')}
                  <input id={`un-${a.id}`} className="fld" inputMode="numeric" value={r.adsenseSlot} onChange={(e) => edit(a.id, { adsenseSlot: e.target.value })} />
                </label>
              </div>
            )}
            {r.type === 'sponsor' && (
              <div className="form">
                <label className="l" htmlFor={`im-${a.id}`}>
                  {t('ad_image')}
                  <input id={`im-${a.id}`} className="fld" value={r.imageUrl} onChange={(e) => edit(a.id, { imageUrl: e.target.value })} placeholder="https://" />
                </label>
                <label className="l" htmlFor={`ln-${a.id}`}>
                  {t('ad_link')}
                  <input id={`ln-${a.id}`} className="fld" value={r.linkUrl} onChange={(e) => edit(a.id, { linkUrl: e.target.value })} placeholder="https://" />
                </label>
                <label className="l" htmlFor={`al-${a.id}`}>
                  {t('ad_alt')}
                  <input id={`al-${a.id}`} className="fld" maxLength={120} value={r.alt} onChange={(e) => edit(a.id, { alt: e.target.value })} />
                </label>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm btn-p" onClick={() => save(a.id)}>{t('save')}</button>
              {msg[a.id] ? <span className="ad-note" role="status">{msg[a.id]}</span> : null}
            </div>
          </div>
        );
      })}
      <div className="card">
        <p className="ad-note">{t('adsense_note')}</p>
      </div>
    </div>
  );
}
