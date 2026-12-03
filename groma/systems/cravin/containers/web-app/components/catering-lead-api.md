---
type: C4 Component
title: Catering lead API
status: stable
groma:
  id: catering-lead-api
  parent: web-app
  code:
    - scanner: react
      file: app/api/catering/lead/route.ts
    - scanner: typescript
      file: app/api/catering/lead/route.ts
      symbol: POST
  technology: Next.js route handler
description: Receives a catering request, rechecks prices, and saves it.
---

The server route behind both catering forms. It reprices the cart from the menu, matches or creates the customer, saves the request as New with a timeline entry, then asks Catering notifications to send the auto-reply and staff alert.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/api/catering/lead/route.ts](../../../../../../app/api/catering/lead/route.ts) | [lib/catering-pricing.ts](../../../../../../lib/catering-pricing.ts) | Reprices the cart | Import |
| [app/api/catering/lead/route.ts](../../../../../../app/api/catering/lead/route.ts) | [lib/catering-customers.ts](../../../../../../lib/catering-customers.ts) | Matches the customer | Import |
| [app/api/catering/lead/route.ts](../../../../../../app/api/catering/lead/route.ts) | [lib/supabase/admin.ts](../../../../../../lib/supabase/admin.ts) | Saves the request | Service connection |
| [app/api/catering/lead/route.ts](../../../../../../app/api/catering/lead/route.ts) | [lib/catering-notify.ts](../../../../../../lib/catering-notify.ts) | Triggers emails | Import |
