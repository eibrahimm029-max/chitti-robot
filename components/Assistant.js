'use client';

import { useState } from 'react';
import { useApp } from './Providers';
import { PageHead, Chip, SignInPrompt, Notice, Crumb } from './ui';
import { TOOLS } from '@/lib/data';

// The one AI tool that is connected so far. It calls /api/ai, which calls Gemini on the server.
export default function Assistant() {
  const { t, L, user, ready, getToken } = useApp();
  const tool = TOOLS.find((x) => x.id === 'assistant');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [left, setLeft] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(e) {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setError('');
    setBusy(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAnswer(data.text);
        setLeft(data.remaining);
      } else if (data.error === 'limit_reached') setError(t('err_limit'));
      else if (data.error === 'not_configured') setError(t('err_not_configured'));
      else setError(t('err_generic'));
    } catch {
      setError(t('err_generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Crumb href="/ai-tools" label={t('tools_title')} />
      <PageHead icon={tool.i} title={L(tool.n)} lead={L(tool.d)}>
        <div style={{ marginTop: 8 }}><Chip k="st_live" tone="ok" /></div>
      </PageHead>
      {!ready ? (
        <p>{t('loading')}</p>
      ) : !user ? (
        <SignInPrompt />
      ) : (
        <div className="stack" style={{ display: 'grid', gap: 14 }}>
          <form className="card form" onSubmit={send}>
            <label className="l" htmlFor="prompt">
              {t('ai_ph')}
              <textarea id="prompt" className="fld" maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-p" style={{ width: 'max-content' }} disabled={busy}>
              {busy ? t('loading') : t('ai_send')}
            </button>
            {left !== null && <small className="ad-note">{t('ai_left')}: {left}</small>}
          </form>
          {error ? <Notice icon="info">{error}</Notice> : null}
          {answer ? <div className="card answer" aria-live="polite">{answer}</div> : null}
        </div>
      )}
    </>
  );
}
