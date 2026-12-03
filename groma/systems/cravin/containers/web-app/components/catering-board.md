---
type: C4 Component
title: Catering board
status: stable
groma:
  id: catering-board
  parent: web-app
  code:
    - scanner: react
      file: app/admin/catering/page.tsx
    - scanner: typescript
      file: app/admin/catering/page.tsx
    - scanner: react
      file: app/admin/catering/StageSection.tsx
    - scanner: typescript
      file: app/admin/catering/StageSection.tsx
      symbol: StageSection
    - scanner: react
      file: app/admin/catering/BadgeList.tsx
    - scanner: typescript
      file: app/admin/catering/BadgeList.tsx
      symbol: BadgeList
    - scanner: react
      file: app/admin/catering/CateringNav.tsx
    - scanner: typescript
      file: app/admin/catering/CateringNav.tsx
      symbol: CateringNav
    - scanner: react
      file: app/admin/catering/loading.tsx
    - scanner: typescript
      file: app/admin/catering/loading.tsx
      symbol: Loading
  technology: React server components
description: Every catering request by stage, with totals and filters.
---

Golda's main screen: requests grouped New to Completed, summary totals, filters by store and date, and badges for requests that need a reply.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/page.tsx](../../../../../../app/admin/catering/page.tsx) | [lib/catering.ts](../../../../../../lib/catering.ts) | Applies badges and totals | Import |
| [app/admin/catering/page.tsx](../../../../../../app/admin/catering/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Reads requests | Staff connection |
