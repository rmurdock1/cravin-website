---
type: C4 Component
title: Lead page
status: stable
groma:
  id: catering-lead-page
  parent: web-app
  code:
    - scanner: react
      file: app/admin/catering/[id]/page.tsx
    - scanner: typescript
      file: app/admin/catering/[id]/page.tsx
    - scanner: react
      file: app/admin/catering/LeadControls.tsx
    - scanner: typescript
      file: app/admin/catering/LeadControls.tsx
    - scanner: react
      file: app/admin/catering/new/page.tsx
    - scanner: typescript
      file: app/admin/catering/new/page.tsx
  technology: React
description: 'One request: contact, event, quote, payment and timeline.'
---

Where staff work a single request: mark contacted, log a call, quote, confirm, record the final amount, and read every change on the timeline. Also the form for adding a request by hand.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/[id]/page.tsx](../../../../../../app/admin/catering/%5Bid%5D/page.tsx) | [app/admin/catering/actions.ts](../../../../../../app/admin/catering/actions.ts) | Saves changes | Server actions |
