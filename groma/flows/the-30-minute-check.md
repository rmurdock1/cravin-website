---
type: Groma Flow
title: The 30-minute check
description: Reminders, retries and the daily backup check.
groma:
  id: the-30-minute-check
---

Netlify wakes the app every half hour. It reminds staff about requests still New past the reply time (only while the store is open), retries failed emails, and once a day compares Netlify Forms with the database.

## Steps

| From | To | Action |
| --- | --- | --- |
| [30-minute catering check](../systems/cravin/containers/web-app/components/catering-timer.md "catering-timer") | [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | Runs reminders and retries |
| [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | [Business hours and holidays](../systems/cravin/containers/web-app/components/business-calendar.md "business-calendar") | Checks the store is open |
| [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | [Netlify Forms](../externals/netlify-forms.md "netlify-forms") | Looks for missed forms, once a day |
| [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | [Email sender](../systems/cravin/containers/web-app/components/email-sender.md "email-sender") | Sends reminders |
| [Email sender](../systems/cravin/containers/web-app/components/email-sender.md "email-sender") | [Resend](../externals/resend.md "resend") | Delivers them |
