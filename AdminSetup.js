'use client';

import { useState } from 'react';
import { useApp } from './Providers';
import { Notice } from './ui';

// Shown to a signed-in non-admin. Lets the site owner become the first admin with the setup key.
export default function AdminSetup() {
  const { t, getToken } = useApp();
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ key }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setMsg(t('setup_done'));
      else if (data.error === 'wrong_key') setMsg(t('setup_wrong'));
      else if (data.error === 'admin_exists') setMsg(t('setup_exists'));
      else if (data.error === 'not_configured') setMsg(t('setup_off'));
      else setMsg(t('err_generic'));
    } catch {
      setMsg(t('err_generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Notice icon="lock">{t('forbidden')}</Notice>
      <form className="card form" style={{ maxWidth: 460 }} onSubmit={submit}>
        <h3 style={{ fontFamily: 'var(--f-head)', fontSize: 16 }}>{t('setup_title')}</h3>
        <p className="lead" style={{ fontSize: 13 }}>{t('setup_body')}</p>
        <label className="l" htmlFor="setup-key">
          {t('setup_key')}
          <input id="setup-key" className="fld" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-p" style={{ width: 'max-content' }} disabled={busy || !key}>{t('setup_btn')}</button>
        {msg ? <p className="ad-note" role="status">{msg}</p> : null}
      </form>
    </div>
  );
}
