---
type: C4 Component
title: Catering actions
status: stable
groma:
  id: catering-actions
  parent: web-app
  code:
    - scanner: typescript
      file: app/admin/catering/actions.ts
  technology: Next.js server actions
description: The checked server actions behind every catering button.
---

Moving a stage (one order or many ticked on the board), marking old orders verified, logging a call, adding a note, saving a quote or details, adding a request by hand, and deleting a customer. Each one checks the person's role, writes a timeline entry, and records an audit row.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/actions.ts](../../../../../../app/admin/catering/actions.ts) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Writes changes | Staff connection |
| [app/admin/catering/actions.ts](../../../../../../app/admin/catering/actions.ts) | [lib/catering-customers.ts](../../../../../../lib/catering-customers.ts) | Matches the customer | Import |
