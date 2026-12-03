---
type: C4 Component
title: Careers page
status: stable
groma:
  id: careers-page
  parent: web-app
  code:
    - scanner: react
      file: app/careers/page.tsx
    - scanner: typescript
      file: app/careers/page.tsx
    - scanner: react
      file: components/careers/CareersPageClient.tsx
    - scanner: typescript
      file: components/careers/CareersPageClient.tsx
      symbol: CareersPageClient
    - scanner: typescript
      file: lib/careers-data.ts
  technology: React
description: Public job listings and the job application form.
---

Lists open roles from the job postings and sends applications, with a résumé, through Form submission to the careers API.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [components/careers/CareersPageClient.tsx](../../../../../../components/careers/CareersPageClient.tsx) | [lib/netlify-forms.ts](../../../../../../lib/netlify-forms.ts) | Submits the application | Import |
