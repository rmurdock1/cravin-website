---
type: C4 Component
title: Customer matching
status: stable
groma:
  id: catering-customers
  parent: web-app
  code:
    - scanner: typescript
      file: lib/catering-customers.ts
    - scanner: typescript
      file: lib/catering-business.ts
  technology: TypeScript
description: Finds the existing customer for a request, or creates one.
---

Matches on email first, then phone, so repeat clients build one history. Also groups contacts by the business they work for.
