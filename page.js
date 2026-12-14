'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/Providers';
import Icon from '@/components/Icon';
import AdSlot from '@/components/AdSlot';
import { Chip, Tiles, SectionHead, ToolCard, Notice } from '@/components/ui';
import { DASH, TOOLS, BOS, DLC, PLANS } from '@/lib/data';

const HERO_CHIPS = [
  ['/tool/assistant', 'chat', ['AI Assistant', 'এআই অ্যাসিস্ট্যান্ট']],
  ['/tool/writing', 'pen', ['AI Writing', 'এআই রাইটিং']],
  ['/tool/image', 'image', ['AI Image', 'এআই ইমেজ']],
  ['/video-studio', 'video', ['AI Video', 'এআই ভিডিও']],
  ['/tool/audio', 'mic', ['AI Audio', 'এআই অডিও']],
  ['/business-os', 'briefcase', ['Business OS', 'বিজনেস ওএস']],
];

export default function Home() {
  const { t, L, q, setQ, user } = useApp();
  const router = useRouter();

  function search(e) {
    e.preventDefault();
    router.push('/ai-tools');
  }

  return (
    <>
      <div style={{ marginBottom: 14 }}>
        <Notice>{t('phase')}</Notice>
      </div>

      <section className="hero">
        <div>
          <span className="tag">
            <Icon id="sparkles" style={{ width: 14, height: 14 }} />
            {t('tagline')}
          </span>
          <h1>{t('h1')}</h1>
          <p className="sub" lang="bn">{t('sub')}</p>
          <form className="search" role="search" onSubmit={search}>
            <label htmlFor="heroq" className="sr-only">{t('search_ph')}</label>
            <input id="heroq" type="search" placeholder={t('search_ph')} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            <button type="submit" aria-label={t('search_btn')}><Icon id="search" /></button>
          </form>
          <div className="hbtns">
            <Link className="btn btn-p" href="/ai-tools">{t('explore')}<Icon id="arrow" /></Link>
            {!user && <Link className="btn btn-o" href="/login?mode=signup">{t('start')}</Link>}
          </div>
        </div>
        <div className="hchips">
          {HERO_CHIPS.map(([href, icon, name]) => (
            <Link key={href} className="hchip" href={href}>
              <Icon id={icon} />
              <span>{L(name)}</span>
            </Link>
          ))}
        </div>
      </section>

      <AdSlot slot="home-hero" />

      <section className="sec" style={{ marginTop: 6 }}>
        <SectionHead title={t('quick')} href="/dashboard" />
        <Tiles items={DASH} />
      </section>

      <section className="sec">
        <SectionHead title={t('featured')} href="/ai-tools" />
        <div className="cards">
          {TOOLS.slice(0, 4).map((x) => <ToolCard key={x.id} tool={x} />)}
        </div>
      </section>

      <AdSlot slot="home-between" />

      <section className="sec">
        <div className="card split">
          <div style={{ display: 'grid', gap: 12 }}>
            <h2>{t('nav_bos')}</h2>
            <p className="lead">{t('bos_intro')}</p>
            <Chip k="st_planned" tone="mute" />
            <Link className="btn btn-p btn-sm" style={{ width: 'max-content' }} href="/business-os">
              {t('open_bos')}<Icon id="arrow" />
            </Link>
          </div>
          <div className="mini">
            {BOS.map((m) => (
              <Link key={m.id} className="tile" href={`/business-os/${m.id}`}>
                <span className="ti"><Icon id={m.i} /></span>
                <span className="tl">{L(m.n)}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <SectionHead title={t('pop_dl')} href="/download-center" />
        <div className="dl-tiles">
          {DLC.map((d) => (
            <Link key={d.n[0]} className="tile" href="/download-center">
              <span className="ti"><Icon id={d.i} /></span>
              <span className="tl">{L(d.n)}</span>
              <small>{t('files0')}</small>
            </Link>
          ))}
        </div>
        <p className="lead" style={{ marginTop: 8, fontSize: 12 }}>{t('pop_note')}</p>
      </section>

      <section className="sec">
        <SectionHead title={t('plans')} href="/vip" />
        <div className="plans">
          {PLANS.map((p) => (
            <Link key={p.id} className="card plan mini-plan" href="/vip">
              <h3>{L(p.n)}</h3>
              <div className="price">{t('not_set')}<small>{t('set_admin')}</small></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="sec">
        <SectionHead title={t('blog_latest')} href="/blog" />
        <div className="empty-box">{t('blog_empty')}</div>
      </section>
    </>
  );
}
