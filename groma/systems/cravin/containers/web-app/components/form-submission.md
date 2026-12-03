---
type: C4 Component
title: Form submission
status: stable
groma:
  id: form-submission
  parent: web-app
  code:
    - scanner: typescript
      file: lib/netlify-forms.ts
  technology: TypeScript
description: Sends website forms to our server and a backup copy to Netlify Forms.
---

Runs in the visitor's browser. Catering requests go to the catering API and job applications to the careers API; each also posts a copy to Netlify Forms as a backup. Records a lead conversion for Analytics.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/netlify-forms.ts](../../../../../../lib/netlify-forms.ts) | [app/api/careers/apply/route.ts](../../../../../../app/api/careers/apply/route.ts) | Calls HTTP endpoint: POST /api/careers/apply | react, typescript |
| [lib/netlify-forms.ts](../../../../../../lib/netlify-forms.ts) | [app/api/catering/lead/route.ts](../../../../../../app/api/catering/lead/route.ts) | Calls HTTP endpoint: POST /api/catering/lead | react, typescript |

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/netlify-forms.ts](../../../../../../lib/netlify-forms.ts) | [Netlify Forms](../../../../../externals/netlify-forms.md "netlify-forms") | Posts a backup copy | HTTPS |
