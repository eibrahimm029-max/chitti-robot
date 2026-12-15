'use client';

import Link from 'next/link';
import { useApp } from '@/components/Providers';
import { PageHead, Chip } from '@/components/ui';
import Icon from '@/components/Icon';
import { BOS } from '@/lib/data';

export default function BusinessOsPage() {
  const { t, L } = useApp();
  return (
    <>
      <PageHead icon="briefcase" title={t('bos_title')} lead={t('bos_lead')} />
      <div className="cards">
        {BOS.map((m) => (
          <Link key={m.id} className="card tcard" href={`/business-os/${m.id}`}>
            <span className="ti"><Icon id={m.i} /></span>
            <div>
              <h3>{L(m.n)}</h3>
              <p>{L(m.d)}</p>
            </div>
            <Chip k="st_planned" tone="mute" />
          </Link>
        ))}
      </div>
    </>
  );
}
