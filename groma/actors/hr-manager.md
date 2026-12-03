---
type: C4 Actor
title: HR manager
status: stable
groma:
  id: hr-manager
---

Runs job postings, applicants and staff records. Sees HR only.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [HR manager](hr-manager.md "hr-manager") | [lib/admin-auth.ts](../../lib/admin-auth.ts) | Signs in | Google |
| [HR manager](hr-manager.md "hr-manager") | [app/admin/postings/page.tsx](../../app/admin/postings/page.tsx) | Posts jobs | Browser |
| [HR manager](hr-manager.md "hr-manager") | [app/admin/applicants/page.tsx](../../app/admin/applicants/page.tsx) | Reviews applicants | Browser |
| [HR manager](hr-manager.md "hr-manager") | [app/admin/staff/page.tsx](../../app/admin/staff/page.tsx) | Keeps staff records | Browser |
