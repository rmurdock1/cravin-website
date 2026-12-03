---
type: C4 Component
title: Analytics
status: stable
groma:
  id: analytics
  parent: web-app
  code:
    - scanner: typescript
      file: lib/analytics.ts
    - scanner: react
      file: components/analytics/AnalyticsProvider.tsx
    - scanner: typescript
      file: components/analytics/AnalyticsProvider.tsx
      symbol: AnalyticsProvider
    - scanner: react
      file: components/analytics/ConversionTracker.tsx
    - scanner: typescript
      file: components/analytics/ConversionTracker.tsx
      symbol: ConversionTracker
    - scanner: react
      file: components/analytics/GoogleAnalytics.tsx
    - scanner: typescript
      file: components/analytics/GoogleAnalytics.tsx
      symbol: GoogleAnalytics
    - scanner: react
      file: components/analytics/MenuViewTracker.tsx
    - scanner: typescript
      file: components/analytics/MenuViewTracker.tsx
      symbol: MenuViewTracker
  technology: Google Analytics 4
description: Counts visits, menu views and leads in Google Analytics, with no personal data.
---

Loads the Google tag on public pages only (never in admin) and sends page views, menu views, order clicks and a generate_lead event. Names, emails and phone numbers are never sent.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/analytics.ts](../../../../../../lib/analytics.ts) | [Google Analytics](../../../../../externals/google-analytics.md "google-analytics") | Sends events | gtag |
