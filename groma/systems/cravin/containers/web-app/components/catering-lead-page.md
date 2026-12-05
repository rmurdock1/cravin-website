---
type: C4 Component
title: Order page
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
    - scanner: react
      file: app/admin/catering/OrderControls.tsx
    - scanner: typescript
      file: app/admin/catering/OrderControls.tsx
  technology: React
description: 'One order as a small dashboard: next step, order details, activity and the customer.'
---

Where staff work a single order. A header that stays on screen holds the ways to reach the customer (email, call, text), Log a call, Add note and the next button for the stage, above a stage bar from New to Completed with Lost and Spam set apart. A rule-based Next step card says what to do. The order card ("Recent order" for the customer's latest, otherwise named by its stage) holds event details, money, items and the customer's message; a switcher links every order from the same customer. Activity combines one box for notes and calls with a filtered history; the Transcripts filter waits for the phone system. Every change goes through the catering actions. Also the form for adding an order by hand.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/[id]/page.tsx](../../../../../../app/admin/catering/%5Bid%5D/page.tsx) | [app/admin/catering/actions.ts](../../../../../../app/admin/catering/actions.ts) | Saves changes | Server actions |
