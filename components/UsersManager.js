'use client';

import { useCallback, useEffect, useState } from 'react';
import { useApp } from './Providers';
import { ROLES, PLANS } from '@/lib/permissions';

export default function UsersManager() {
  const { t, getToken } = useApp();
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const token = await getToken();
    const res = await fetch('/api/admin/users', { headers: { authorization: `Bearer ${token}` } });
    if (res.ok) setUsers((await res.json()).users);
  }, [getToken]);

  useEffect(() => { load(); }, [load]);

  const edit = (uid, patch) => setUsers((list) => list.map((u) => (u.uid === uid ? { ...u, ...patch } : u)));

  async function save(u) {
    setMsg('');
    const token = await getToken();
    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ uid: u.uid, role: u.role, plan: u.plan, disabled: u.disabled }),
    });
    setMsg(res.ok ? t('saved') : t('err_generic'));
    if (!res.ok) load();
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {msg ? <div className="note" role="status"><span>{msg}</span></div> : null}
      <div className="scroll-x">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('email')}</th>
              <th>{t('role')}</th>
              <th>{t('plan')}</th>
              <th>{t('disabled')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.uid}>
                <td>{u.email}</td>
                <td>
                  <select className="fld" aria-label={t('role')} value={u.role} onChange={(e) => edit(u.uid, { role: e.target.value })}>
                    {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                <td>
                  <select className="fld" aria-label={t('plan')} value={u.plan} onChange={(e) => edit(u.uid, { plan: e.target.value })}>
                    {PLANS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </td>
                <td>
                  <input type="checkbox" aria-label={t('disabled')} checked={u.disabled} onChange={(e) => edit(u.uid, { disabled: e.target.checked })} />
                </td>
                <td><button type="button" className="btn btn-sm" onClick={() => save(u)}>{t('save')}</button></td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr><td className="empty" colSpan={5}>{t('loading')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
