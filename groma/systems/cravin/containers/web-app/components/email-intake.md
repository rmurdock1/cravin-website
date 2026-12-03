---
type: C4 Component
title: Email intake
description: Turns forwarded catering emails into draft requests.
status: draft
groma:
  id: email-intake
  parent: web-app
  draft: catering-phase-3
---

Golda forwards a thread to an intake address. Claude reads it into a fixed form and proposes a new request or an update; it can attach the email to a lead, but staff click to create a lead or change stage, amounts or payment. Inbound mail is treated as untrusted.

## Draft relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Email intake](email-intake.md "email-intake") | [Anthropic Claude](../../../../../externals/anthropic-claude.md "anthropic-claude") | Drafts the request | Claude API |
