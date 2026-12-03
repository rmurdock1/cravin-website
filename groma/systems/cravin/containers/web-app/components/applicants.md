---
type: C4 Component
title: Applicants
status: stable
groma:
  id: applicants
  parent: web-app
  code:
    - scanner: react
      file: app/admin/applicants/page.tsx
    - scanner: typescript
      file: app/admin/applicants/page.tsx
    - scanner: react
      file: app/admin/applicants/[id]/page.tsx
    - scanner: typescript
      file: app/admin/applicants/[id]/page.tsx
    - scanner: react
      file: app/admin/applicants/loading.tsx
    - scanner: typescript
      file: app/admin/applicants/loading.tsx
      symbol: Loading
    - scanner: react
      file: app/admin/applicants/ApplicantControls.tsx
    - scanner: typescript
      file: app/admin/applicants/ApplicantControls.tsx
    - scanner: typescript
      file: app/admin/applicants/actions.ts
    - scanner: typescript
      file: lib/applicants-data.ts
  technology: React
description: Review and move job applicants through hiring.
---

Lists applicants per posting, shows their résumé and answers, and records decisions.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/applicants/page.tsx](../../../../../../app/admin/applicants/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Reads applicants | Staff connection |
