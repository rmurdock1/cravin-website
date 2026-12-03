---
type: C4 Component
title: Store hand-off
description: Sends the kitchen sheet to the store and tracks Got it.
status: draft
groma:
  id: store-hand-off
  parent: web-app
  draft: catering-phase-3
---

Emails or texts the store the order sheet, waits for a Got it confirmation, reminds if none, re-sends on changes, and sends the customer a thank-you with the store's review link.

## Draft relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Store hand-off](store-hand-off.md "store-hand-off") | [Quo](../../../../../externals/quo.md "quo") | Texts the store | Quo SMS API |
