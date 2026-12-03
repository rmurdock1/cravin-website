---
type: C4 Component
title: Email sender
status: stable
groma:
  id: email-sender
  parent: web-app
  code:
    - scanner: typescript
      file: lib/mail.ts
  technology: Resend HTTPS API
description: One small wrapper that sends email through Resend.
---

Every outgoing email passes through here, with retries and a duplicate guard, so the email provider can be swapped in one place.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/mail.ts](../../../../../../lib/mail.ts) | [Resend](../../../../../externals/resend.md "resend") | Delivers email | HTTPS |
