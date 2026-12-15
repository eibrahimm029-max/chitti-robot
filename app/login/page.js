'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { clientAuth } from '@/lib/firebaseClient';
import { useApp } from '@/components/Providers';
import { PageHead, Notice } from '@/components/ui';

export default function LoginPage() {
  const { t, firebaseReady } = useApp();
  const router = useRouter();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // /login?mode=signup opens the sign-up tab. Read here, not with useSearchParams,
  // so the page can still be built as a static page.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'signup') setMode('signup');
  }, []);

  if (!firebaseReady) {
    return (
      <>
        <PageHead icon="user" title={t('login')} />
        <Notice>{t('setup_missing')}</Notice>
      </>
    );
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const auth = clientAuth();
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      router.push('/');
    } catch (err) {
      const c = err?.code || '';
      if (c === 'auth/email-already-in-use') setError(t('err_email_used'));
      else if (c === 'auth/weak-password') setError(t('err_weak'));
      else if (c.startsWith('auth/invalid') || c === 'auth/user-not-found' || c === 'auth/wrong-password') setError(t('err_credentials'));
      else setError(t('err_generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead icon="user" title={mode === 'login' ? t('login') : t('signup')} />
      <form className="card form" onSubmit={submit} style={{ maxWidth: 460 }}>
        <div className="pills">
          <button type="button" className="pill" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>{t('login')}</button>
          <button type="button" className="pill" aria-pressed={mode === 'signup'} onClick={() => setMode('signup')}>{t('signup')}</button>
        </div>
        {mode === 'signup' && (
          <label className="l" htmlFor="name">
            {t('fullname')}
            <input id="name" className="fld" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label className="l" htmlFor="email">
          {t('email')}
          <input id="email" className="fld" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="l" htmlFor="password">
          {t('password')}
          <input id="password" className="fld" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {error ? <div className="note" role="alert"><span>{error}</span></div> : null}
        <button type="submit" className="btn btn-p" disabled={busy}>{mode === 'login' ? t('login') : t('signup')}</button>
      </form>
    </>
  );
}
