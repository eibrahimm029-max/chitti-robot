'use client';

import { useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { clientAuth } from '@/lib/firebaseClient';
import { useApp } from '@/components/Providers';
import { PageHead, Chip } from '@/components/ui';
import Icon from '@/components/Icon';

export default function PreferencesPage() {
  const { t, lang, setLang, theme, setTheme, user, profile, logout } = useApp();
  const [msg, setMsg] = useState('');

  async function reset() {
    setMsg('');
    try {
      await sendPasswordResetEmail(clientAuth(), user.email);
      setMsg(t('reset_sent'));
    } catch {
      setMsg(t('err_generic'));
    }
  }

  return (
    <>
      <PageHead icon="sliders" title={t('pref_title')} />
      <div className="cards" style={{ marginBottom: 16 }}>
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{t('pref_lang')}</h3>
          <div className="pills">
            {[['bn', 'বাংলা'], ['en', 'English']].map(([k, label]) => (
              <button key={k} type="button" className="pill" aria-pressed={lang === k} onClick={() => setLang(k)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{t('pref_theme')}</h3>
          <div className="pills">
            {['light', 'dark', 'system'].map((k) => (
              <button key={k} type="button" className="pill" aria-pressed={theme === k} onClick={() => setTheme(k)}>{t(k)}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="cards">
        <div className="card tcard">
          <span className="ti"><Icon id="user" /></span>
          <div>
            <h3>{t('p_profile')}</h3>
            <p>{user ? `${profile?.name || ''} · ${user.email}` : t('need_signin_short')}</p>
          </div>
          {user ? <Chip k="st_live" tone="ok" /> : <Chip k="st_planned" tone="mute" />}
        </div>
        <div className="card tcard">
          <span className="ti"><Icon id="bell" /></span>
          <div>
            <h3>{t('p_notif')}</h3>
            <p>{t('p_notif_d')}</p>
          </div>
          <Chip k="soon" tone="mute" />
        </div>
        <div className="card tcard">
          <span className="ti"><Icon id="lock" /></span>
          <div>
            <h3>{t('p_sec')}</h3>
            <p>{t('p_sec_d')}</p>
          </div>
          {user ? (
            <>
              <button type="button" className="btn btn-sm" onClick={reset}>{t('reset_pw')}</button>
              {msg ? <p className="ad-note" role="status">{msg}</p> : null}
            </>
          ) : (
            <Chip k="st_planned" tone="mute" />
          )}
        </div>
        <div className="card tcard">
          <span className="ti"><Icon id="shield" /></span>
          <div>
            <h3>{t('p_acct')}</h3>
            <p>{t('p_acct_d')}</p>
          </div>
          {user ? (
            <button type="button" className="btn btn-sm" onClick={logout}>{t('logout')}</button>
          ) : (
            <Chip k="st_planned" tone="mute" />
          )}
        </div>
      </div>
    </>
  );
}
