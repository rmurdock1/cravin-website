---
type: C4 Actor
title: Owner
status: stable
groma:
  id: owner
---

Sees everything: catering, HR, settings and the audit trail. Approves go-live and changes settings.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Owner](owner.md "owner") | [lib/admin-auth.ts](../../lib/admin-auth.ts) | Signs in | Google |
| [Owner](owner.md "owner") | [app/admin/catering/settings/page.tsx](../../app/admin/catering/settings/page.tsx) | Sets alerts and rules | Browser |
| [Owner](owner.md "owner") | [app/admin/team/page.tsx](../../app/admin/team/page.tsx) | Invites staff | Browser |
