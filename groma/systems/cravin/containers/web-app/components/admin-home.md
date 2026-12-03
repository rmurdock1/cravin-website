---
type: C4 Component
title: Admin home
status: stable
groma:
  id: admin-home
  parent: web-app
  code:
    - scanner: react
      file: app/admin/page.tsx
    - scanner: typescript
      file: app/admin/page.tsx
      symbol: AdminHome
    - scanner: react
      file: app/admin/layout.tsx
    - scanner: typescript
      file: app/admin/layout.tsx
    - scanner: react
      file: components/admin/AdminBreadcrumb.tsx
    - scanner: typescript
      file: components/admin/AdminBreadcrumb.tsx
      symbol: AdminBreadcrumb
    - scanner: react
      file: app/admin/guide/page.tsx
    - scanner: typescript
      file: app/admin/guide/page.tsx
  technology: React
description: The admin landing page, layout and staff guide.
---

Shows each person the areas their role allows, with a needs-reply count for catering, and signs people out after they're idle.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/page.tsx](../../../../../../app/admin/page.tsx) | [lib/catering.ts](../../../../../../lib/catering.ts) | Counts needs-reply | Import |
