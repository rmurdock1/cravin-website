---
type: C4 Component
title: Customers and businesses
status: stable
groma:
  id: catering-customer-pages
  parent: web-app
  code:
    - scanner: react
      file: app/admin/catering/customers/page.tsx
    - scanner: typescript
      file: app/admin/catering/customers/page.tsx
    - scanner: react
      file: app/admin/catering/customers/[id]/page.tsx
    - scanner: typescript
      file: app/admin/catering/customers/[id]/page.tsx
  technology: React
description: Every catering customer and the businesses they belong to.
---

Lists customers with their request count and booked total, groups repeat businesses, and lets an owner delete a customer on request.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/customers/page.tsx](../../../../../../app/admin/catering/customers/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Reads customers | Staff connection |
