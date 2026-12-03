---
type: C4 Component
title: Careers apply API
status: stable
groma:
  id: careers-apply-api
  parent: web-app
  code:
    - scanner: react
      file: app/api/careers/apply/route.ts
    - scanner: typescript
      file: app/api/careers/apply/route.ts
      symbol: POST
  technology: Next.js route handler
description: Receives a job application and its résumé.
---

Saves the applicant to the database and the résumé to file storage.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/api/careers/apply/route.ts](../../../../../../app/api/careers/apply/route.ts) | [lib/supabase/admin.ts](../../../../../../lib/supabase/admin.ts) | Saves the applicant | Service connection |
