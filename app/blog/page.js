'use client';

import { useApp } from '@/components/Providers';
import { PageHead } from '@/components/ui';
import AdSlot from '@/components/AdSlot';

export default function BlogPage() {
  const { t } = useApp();
  return (
    <>
      <PageHead icon="book" title={t('blog_title')} lead={t('blog_lead')} />
      <div className="empty-box">{t('blog_empty')}</div>
      <AdSlot slot="blog-article" />
    </>
  );
}
