---
type: C4 Actor
title: Catering manager
status: stable
groma:
  id: catering-manager
---

Golda and whoever helps her. Works every catering request on the board, from New to Completed. Sees catering only.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Catering manager](catering-manager.md "catering-manager") | [lib/admin-auth.ts](../../lib/admin-auth.ts) | Signs in | Google |
| [Catering manager](catering-manager.md "catering-manager") | [app/admin/catering/page.tsx](../../app/admin/catering/page.tsx) | Works requests | Browser |
| [Catering manager](catering-manager.md "catering-manager") | [app/admin/catering/[id]/page.tsx](../../app/admin/catering/%5Bid%5D/page.tsx) | Updates a request | Browser |
