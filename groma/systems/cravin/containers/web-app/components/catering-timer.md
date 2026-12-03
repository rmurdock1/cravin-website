---
type: C4 Component
title: 30-minute catering check
status: stable
groma:
  id: catering-timer
  parent: web-app
  code:
    - scanner: react
      file: app/api/catering/cron/route.ts
    - scanner: typescript
      file: app/api/catering/cron/route.ts
    - scanner: typescript
      file: lib/cron-auth.ts
  technology: Netlify Scheduled Functions
description: The job Netlify runs every 30 minutes for catering.
---

A Netlify scheduled function (netlify/functions/catering-cron.mts) calls this route every half hour with a signed token. It runs Catering notifications' reminders, retries and the daily backup check.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/api/catering/cron/route.ts](../../../../../../app/api/catering/cron/route.ts) | [lib/catering-notify.ts](../../../../../../lib/catering-notify.ts) | Runs reminders and retries | Every 30 minutes |
