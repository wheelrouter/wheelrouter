import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, Bell, Newspaper, Rocket } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import { publicAnnouncements } from '#/lib/public-announcements'

export const Route = createFileRoute('/announcements')({
  head: () => ({
    links: [
      { href: '/announcements', rel: 'canonical' },
      ...createLocaleAlternateLinks('/announcements'),
      { href: '/roadmap', rel: 'related' },
    ],
    meta: [
      { title: 'WheelRouter Announcements' },
      {
        name: 'description',
        content:
          'Public release notes for WheelRouter milestones, OpenRouter-style gateway surfaces, and operational updates.',
      },
      { property: 'og:title', content: 'WheelRouter Announcements' },
      {
        property: 'og:description',
        content:
          'Track shipped WheelRouter milestones across model discovery, routing, billing, status, and developer docs.',
      },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'WheelRouter Announcements',
          url: '/announcements',
          description:
            'Public release notes for WheelRouter milestones, OpenRouter-style gateway surfaces, and operational updates.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          // Keep the structured data generated from the same source that powers
          // the page, so release notes cannot drift between UI and crawlers.
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: publicAnnouncements.length,
            itemListElement: publicAnnouncements.map((announcement, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: announcement.titleKey,
              url: announcement.href,
            })),
          },
        }),
      },
    ],
  }),
  component: AnnouncementsPage,
})

function AnnouncementsPage() {
  const { t } = useI18n()

  return (
    <main className="models-page announcements-page">
      <section className="docs-hero announcements-hero">
        <p className="eyebrow">{t('announcements.eyebrow')}</p>
        <h1>{t('announcements.title')}</h1>
        <p className="muted">{t('announcements.subtitle')}</p>
        <div className="home-actions">
          <Link className="button-link" to="/roadmap">
            {t('common.roadmap')}
          </Link>
          <Link className="button-link secondary" to="/status">
            {t('common.status')}
          </Link>
          <Link className="button-link secondary" to="/labs">
            {t('common.labs')}
          </Link>
        </div>
      </section>

      <section className="announcement-summary-grid" aria-label={t('announcements.summaryLabel')}>
        {announcementSummary(t).map((item) => (
          <article key={item.title}>
            {item.icon}
            <strong>{item.value}</strong>
            <span>{item.title}</span>
          </article>
        ))}
      </section>

      <section className="announcement-feed">
        {publicAnnouncements.map((announcement) => (
          <article key={announcement.titleKey}>
            <div>
              <span>{announcement.date}</span>
              <small>{t(announcement.labelKey)}</small>
            </div>
            <div>
              <h2>{t(announcement.titleKey)}</h2>
              <p>{t(announcement.bodyKey)}</p>
              <Link className="button-link secondary" to={announcement.href}>
                {t('announcements.readMore')}
                <ArrowRight size={18} />
              </Link>
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}

function announcementSummary(t: (key: string) => string) {
  // These are release-process signals rather than vanity metrics. They help
  // users understand whether the platform is actively shipping, documented, and
  // operated with status visibility.
  return [
    {
      icon: <Newspaper size={28} />,
      title: t('announcements.summaryPosts'),
      value: publicAnnouncements.length.toString(),
    },
    {
      icon: <Rocket size={28} />,
      title: t('announcements.summaryLatest'),
      value: publicAnnouncements[0]?.date ?? 'v0',
    },
    {
      icon: <Bell size={28} />,
      title: t('announcements.summaryStatus'),
      value: t('announcements.summaryStatusValue'),
    },
  ] as const
}
