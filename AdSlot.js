'use client';

import { useEffect } from 'react';
import { useApp } from './Providers';
import { ADS } from '@/lib/data';
import { validateAd } from '@/lib/ads';

function loadAdsenseScript(client) {
  if (document.getElementById('adsense-js')) return;
  const s = document.createElement('script');
  s.id = 'adsense-js';
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
}

// One reserved advertisement placement. It always carries the label
// "Advertisement" / "বিজ্ঞাপন". With no ad configured it shows nothing to visitors.
// Admins see a dashed box so they can find the placement.
export default function AdSlot({ slot, className = '' }) {
  const { t, L, ads, profile } = useApp();
  const raw = ads?.[slot];
  const checked = raw ? validateAd(slot, raw) : null;
  const cfg = checked && checked.ok && checked.value.type !== 'none' ? checked.value : null;
  const def = ADS.find((a) => a.id === slot);
  const adsenseKey = cfg?.type === 'adsense' ? `${cfg.adsenseClient}/${cfg.adsenseSlot}` : '';

  useEffect(() => {
    if (!adsenseKey) return;
    loadAdsenseScript(adsenseKey.split('/')[0]);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {}
  }, [adsenseKey]);

  if (!cfg) {
    if (profile?.role !== 'admin') return null;
    return (
      <aside className={`ad ${className}`} aria-label={t('ad')} data-slot={slot}>
        <span className="lab">{t('ad')}</span>
        <div className="ad-in">
          <span>{def ? L(def.n) : slot}</span>
          <small>{t('ad_admin_only')}</small>
        </div>
      </aside>
    );
  }

  return (
    <aside className={`ad live ${className}`} aria-label={t('ad')} data-slot={slot}>
      <span className="lab">{t('ad')}</span>
      <div className="ad-in">
        {cfg.type === 'adsense' ? (
          <ins
            key={adsenseKey}
            className="adsbygoogle"
            style={{ display: 'block', width: '100%' }}
            data-ad-client={cfg.adsenseClient}
            data-ad-slot={cfg.adsenseSlot}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        ) : (
          <a href={cfg.linkUrl} target="_blank" rel="sponsored noopener noreferrer">
            <img src={cfg.imageUrl} alt={cfg.alt} loading="lazy" />
          </a>
        )}
      </div>
    </aside>
  );
}
