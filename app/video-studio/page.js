'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { PageHead, Chip } from '@/components/ui';
import Icon from '@/components/Icon';
import AdSlot from '@/components/AdSlot';
import { VMODES, VICON } from '@/lib/data';

const EXTRA = [
  ['m_prev', 'play', 'vprev'],
  ['m_lib', 'folder', 'vlib'],
  ['m_dl', 'download', 'vlib'],
];

// Layout for the video studio. No video is generated until a video provider is connected.
export default function VideoStudioPage() {
  const { t } = useApp();
  const [mode, setMode] = useState('topic');
  const ph = mode === 'topic' ? t('ph_topic') : t('ph_script');

  function jump(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <>
      <PageHead icon="film" title={t('vid_title')} lead={t('vid_lead')}>
        <div style={{ marginTop: 8 }}><Chip k="st_api" tone="warn" /></div>
      </PageHead>

      <div className="tiles">
        {VMODES.map((m) => (
          <button
            key={m}
            type="button"
            className="tile"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            style={{ cursor: 'pointer', font: 'inherit', color: 'inherit', ...(mode === m ? { borderColor: 'var(--blue)', background: 'var(--blue-soft)' } : {}) }}
          >
            <span className="ti"><Icon id={VICON[m]} /></span>
            <span className="tl">{t(`m_${m}`)}</span>
          </button>
        ))}
        {EXTRA.map(([key, icon, target]) => (
          <button key={key} type="button" className="tile" onClick={() => jump(target)} style={{ cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
            <span className="ti"><Icon id={icon} /></span>
            <span className="tl">{t(key)}</span>
          </button>
        ))}
      </div>

      <div className="vgrid" style={{ marginTop: 16 }}>
        <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
          <div className="vprev" id="vprev">
            <div>
              <Icon id="play" />
              <p>{t('prev_empty')}</p>
            </div>
          </div>
          <div className="card" id="vlib">
            <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16, marginBottom: 10 }}>{t('m_lib')}</h3>
            <div className="lib"><div /><div /><div /></div>
            <p className="lead" style={{ fontSize: 13, marginTop: 10 }}>{t('lib_empty')}</p>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14, alignContent: 'start', minWidth: 0 }}>
          <div className="card form">
            <div>
              <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{t(`m_${mode}`)}</h3>
              <p className="lead" style={{ fontSize: 13 }}>{t(`md_${mode}`)}</p>
            </div>
            {mode === 'topic' ? (
              <input id="v-topic" className="fld" placeholder={ph} aria-label={ph} disabled />
            ) : (
              <textarea id="v-script" className="fld" placeholder={ph} aria-label={ph} disabled />
            )}
            <div className="two">
              <label className="l" htmlFor="v-ratio">
                {t('ratio')}
                <select id="v-ratio" className="fld" disabled><option>16:9</option><option>9:16</option><option>1:1</option></select>
              </label>
              <label className="l" htmlFor="v-lang">
                {t('voice_lang')}
                <select id="v-lang" className="fld" disabled><option>{t('bangla')}</option><option>{t('english')}</option></select>
              </label>
            </div>
            <button type="button" className="btn btn-p" disabled style={{ width: 'max-content' }}>{t('generate')}</button>
          </div>
          <div className="card status">
            <h4><Icon id="key" />{t('vid_off')}</h4>
            <p>{t('vid_off_body')}</p>
          </div>
        </div>
      </div>
      <AdSlot slot="video-below" />
    </>
  );
}
