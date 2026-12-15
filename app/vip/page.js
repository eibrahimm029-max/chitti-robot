'use client';

import Link from 'next/link';
import { useApp } from '@/components/Providers';
import { PageHead } from '@/components/ui';
import Icon from '@/components/Icon';
import { PLANS } from '@/lib/data';

export default function VipPage() {
  const { t, L, user, profile } = useApp();
  return (
    <>
      <PageHead icon="crown" title={t('vip_title')} lead={t('vip_lead')} />
      <div className="plans">
        {PLANS.map((p) => {
          const current = profile?.plan === (p.id === 'pro' ? 'business_pro' : p.id === 'ent' ? 'enterprise' : p.id);
          const status = !user ? t('not_signed') : current ? t('current_plan') : t('not_subscribed');
          return (
            <article key={p.id} className="card plan">
              <h3>{L(p.n)}</h3>
              <div className="price">{t('not_set')}<small>{t('price')} · {t('set_admin')}</small></div>
              <div>
                <h4>{t('benefits')}</h4>
                <ul>
                  {p.b.map((x) => (
                    <li key={x[0]}><Icon id="check" /><span>{L(x)}</span></li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>{t('limits')}</h4>
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>{t('set_admin')}</p>
              </div>
              <div>
                <h4>{t('sub_status')}</h4>
                <p style={{ fontSize: 13 }}>{status}</p>
              </div>
              {p.id === 'free' ? (
                <Link className="btn btn-sm" href="/login?mode=signup">{t('start_free')}</Link>
              ) : (
                <>
                  <button type="button" className="btn btn-sm" disabled>{t('choose')}</button>
                  <p style={{ fontSize: 11, color: 'var(--muted)' }}>{t('soon')}</p>
                </>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
