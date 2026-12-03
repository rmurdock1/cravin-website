---
type: C4 Component
title: Website pages
status: stable
groma:
  id: website-pages
  parent: web-app
  code:
    - scanner: react
      file: app/page.tsx
    - scanner: typescript
      file: app/page.tsx
    - scanner: react
      file: app/about/page.tsx
    - scanner: typescript
      file: app/about/page.tsx
    - scanner: react
      file: app/menu/page.tsx
    - scanner: typescript
      file: app/menu/page.tsx
    - scanner: react
      file: components/menu/MenuTabs.tsx
    - scanner: typescript
      file: components/menu/MenuTabs.tsx
      symbol: MenuTabs
    - scanner: typescript
      file: lib/menu-data.ts
    - scanner: react
      file: app/locations/page.tsx
    - scanner: typescript
      file: app/locations/page.tsx
    - scanner: react
      file: app/mount-vernon/page.tsx
    - scanner: typescript
      file: app/mount-vernon/page.tsx
    - scanner: react
      file: app/ossining/page.tsx
    - scanner: typescript
      file: app/ossining/page.tsx
    - scanner: react
      file: app/white-plains/page.tsx
    - scanner: typescript
      file: app/white-plains/page.tsx
    - scanner: react
      file: components/locations/LocationPageContent.tsx
    - scanner: typescript
      file: components/locations/LocationPageContent.tsx
      symbol: LocationPageContent
    - scanner: react
      file: components/home/LocationWelcome.tsx
    - scanner: typescript
      file: components/home/LocationWelcome.tsx
      symbol: LocationWelcome
    - scanner: typescript
      file: lib/location-embeds.ts
      symbol: mapEmbeds
    - scanner: react
      file: app/contact/page.tsx
    - scanner: typescript
      file: app/contact/page.tsx
    - scanner: react
      file: components/forms/ContactForm.tsx
    - scanner: typescript
      file: components/forms/ContactForm.tsx
      symbol: ContactForm
    - scanner: react
      file: components/forms/PhoneInput.tsx
    - scanner: typescript
      file: components/forms/PhoneInput.tsx
    - scanner: react
      file: app/order/page.tsx
    - scanner: typescript
      file: app/order/page.tsx
    - scanner: react
      file: app/success/page.tsx
    - scanner: typescript
      file: app/success/page.tsx
    - scanner: react
      file: app/not-found.tsx
    - scanner: typescript
      file: app/not-found.tsx
      symbol: NotFound
    - scanner: react
      file: app/error.tsx
    - scanner: typescript
      file: app/error.tsx
      symbol: Error
    - scanner: react
      file: app/layout.tsx
    - scanner: typescript
      file: app/layout.tsx
    - scanner: react
      file: components/layout/Navbar.tsx
    - scanner: typescript
      file: components/layout/Navbar.tsx
      symbol: Navbar
    - scanner: react
      file: components/layout/Footer.tsx
    - scanner: typescript
      file: components/layout/Footer.tsx
      symbol: Footer
    - scanner: react
      file: components/layout/MobileMenu.tsx
    - scanner: typescript
      file: components/layout/MobileMenu.tsx
      symbol: MobileMenu
    - scanner: react
      file: components/layout/AnnouncementBar.tsx
    - scanner: typescript
      file: components/layout/AnnouncementBar.tsx
      symbol: AnnouncementBar
    - scanner: react
      file: components/layout/SkipLink.tsx
    - scanner: typescript
      file: components/layout/SkipLink.tsx
      symbol: SkipLink
    - scanner: react
      file: components/layout/StickyOrderButton.tsx
    - scanner: typescript
      file: components/layout/StickyOrderButton.tsx
      symbol: StickyOrderButton
    - scanner: react
      file: components/layout/ThemeToggle.tsx
    - scanner: typescript
      file: components/layout/ThemeToggle.tsx
      symbol: ThemeToggle
    - scanner: react
      file: lib/theme-context.tsx
    - scanner: typescript
      file: lib/theme-context.tsx
    - scanner: react
      file: components/layout/HideOnAdmin.tsx
    - scanner: typescript
      file: components/layout/HideOnAdmin.tsx
      symbol: HideOnAdmin
    - scanner: react
      file: components/layout/FaqSection.tsx
    - scanner: typescript
      file: components/layout/FaqSection.tsx
      symbol: FaqSection
    - scanner: typescript
      file: lib/faq-data.ts
    - scanner: typescript
      file: app/robots.ts
      symbol: robots
    - scanner: typescript
      file: app/sitemap.ts
      symbol: sitemap
    - scanner: typescript
      file: lib/json-ld.ts
    - scanner: typescript
      file: lib/images.ts
    - scanner: typescript
      file: next.config.ts
      symbol: nextConfig
  technology: Next.js pages, React
description: 'The public site: home, menu, locations, store pages, contact and order links.'
---

Every page a customer browses, plus the shared header, footer, mobile menu, theme toggle and SEO files (sitemap, robots, structured data). Order buttons link out to Uber Eats and ezCater per store. Store details come from Store info.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/page.tsx](../../../../../../app/page.tsx) | [Ordering partners](../../../../../externals/ordering-partners.md "ordering-partners") | Links to ordering | Links |
| [app/page.tsx](../../../../../../app/page.tsx) | [lib/site-data.ts](../../../../../../lib/site-data.ts) | Reads store details | Import |
| [app/layout.tsx](../../../../../../app/layout.tsx) | [lib/analytics.ts](../../../../../../lib/analytics.ts) | Records visits | Import |
