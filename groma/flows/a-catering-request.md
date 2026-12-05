---
type: Groma Flow
title: A catering request
description: From the website form to Golda's board.
groma:
  id: a-catering-request
---

Follow one catering request: the customer submits the form, the server rechecks prices and saves it, emails go out, and the catering manager works it to Completed.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Customer](../actors/customer.md "customer") | [Catering order page](../systems/cravin/containers/web-app/components/catering-order-page.md "catering-order-page") | Fills in the catering form |
| [Catering order page](../systems/cravin/containers/web-app/components/catering-order-page.md "catering-order-page") | [Form submission](../systems/cravin/containers/web-app/components/form-submission.md "form-submission") | Submits the form |
| [Form submission](../systems/cravin/containers/web-app/components/form-submission.md "form-submission") | [Netlify Forms](../externals/netlify-forms.md "netlify-forms") | Keeps a backup copy |
| [Form submission](../systems/cravin/containers/web-app/components/form-submission.md "form-submission") | [Catering lead API](../systems/cravin/containers/web-app/components/catering-lead-api.md "catering-lead-api") | Sends the request to our server |
| [Catering lead API](../systems/cravin/containers/web-app/components/catering-lead-api.md "catering-lead-api") | [Catering menu and pricing](../systems/cravin/containers/web-app/components/catering-pricing.md "catering-pricing") | Rechecks every price |
| [Catering lead API](../systems/cravin/containers/web-app/components/catering-lead-api.md "catering-lead-api") | [Customer matching](../systems/cravin/containers/web-app/components/catering-customers.md "catering-customers") | Finds or creates the customer |
| [Catering lead API](../systems/cravin/containers/web-app/components/catering-lead-api.md "catering-lead-api") | [Database connections](../systems/cravin/containers/web-app/components/database-clients.md "database-clients") | Saves it as New with a timeline |
| [Catering lead API](../systems/cravin/containers/web-app/components/catering-lead-api.md "catering-lead-api") | [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | Asks for the emails |
| [Catering notifications](../systems/cravin/containers/web-app/components/catering-notifications.md "catering-notifications") | [Email sender](../systems/cravin/containers/web-app/components/email-sender.md "email-sender") | Sends the reply and the staff alert |
| [Email sender](../systems/cravin/containers/web-app/components/email-sender.md "email-sender") | [Resend](../externals/resend.md "resend") | Delivers them |
| [Catering manager](../actors/catering-manager.md "catering-manager") | [Catering board](../systems/cravin/containers/web-app/components/catering-board.md "catering-board") | Sees the new request |
| [Catering manager](../actors/catering-manager.md "catering-manager") | [Order page](../systems/cravin/containers/web-app/components/catering-lead-page.md "catering-lead-page") | Contacts, quotes and confirms |
| [Order page](../systems/cravin/containers/web-app/components/catering-lead-page.md "catering-lead-page") | [Catering actions](../systems/cravin/containers/web-app/components/catering-actions.md "catering-actions") | Saves each change |
| [Catering actions](../systems/cravin/containers/web-app/components/catering-actions.md "catering-actions") | [Database connections](../systems/cravin/containers/web-app/components/database-clients.md "database-clients") | Records the change and the timeline |
