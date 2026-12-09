export type PublicAnnouncement = {
  bodyKey: string
  date: string
  href: string
  labelKey: string
  titleKey: string
}

export const publicAnnouncements = [
  // Keep the public announcement feed deterministic and route-backed. It is a
  // product changelog, not a free-form blog CMS, so release links should point
  // to shipped surfaces that smoke tests can verify.
  {
    bodyKey: 'home.announcementPlaygroundBody',
    date: 'v0.12',
    href: '/playground',
    labelKey: 'announcements.labelPlatform',
    titleKey: 'home.announcementPlaygroundTitle',
  },
  {
    bodyKey: 'home.announcementAppsBody',
    date: 'v0.11',
    href: '/apps',
    labelKey: 'announcements.labelPlatform',
    titleKey: 'home.announcementAppsTitle',
  },
  {
    bodyKey: 'home.announcementRoutingBody',
    date: 'v0.10',
    href: '/docs',
    labelKey: 'announcements.labelRouting',
    titleKey: 'home.announcementRoutingTitle',
  },
  {
    bodyKey: 'home.announcementBillingBody',
    date: 'v0.8',
    href: '/billing',
    labelKey: 'announcements.labelBilling',
    titleKey: 'home.announcementBillingTitle',
  },
] satisfies PublicAnnouncement[]
