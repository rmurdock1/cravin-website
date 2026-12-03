---
type: C4 Component
title: Catering notifications
status: stable
groma:
  id: catering-notifications
  parent: web-app
  code:
    - scanner: typescript
      file: lib/catering-notify.ts
    - scanner: typescript
      file: lib/catering-emails.ts
  technology: TypeScript
description: 'Automatic emails: customer replies, staff alerts and reminders.'
---

Writes and sends the customer auto-reply and the alert to catering@ for each new request, retries failed sends, sends reminders when a request sits in New too long, and once a day checks Netlify Forms for any request the database missed. Every send is recorded on the lead's timeline.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/catering-notify.ts](../../../../../../lib/catering-notify.ts) | [lib/mail.ts](../../../../../../lib/mail.ts) | Sends emails | Import |
| [lib/catering-notify.ts](../../../../../../lib/catering-notify.ts) | [lib/business-days.ts](../../../../../../lib/business-days.ts) | Checks open hours | Import |
| [lib/catering-notify.ts](../../../../../../lib/catering-notify.ts) | [Netlify Forms](../../../../../externals/netlify-forms.md "netlify-forms") | Checks for missed forms | Netlify API, daily |
