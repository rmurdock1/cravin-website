---
type: C4 Component
title: Catering menu and pricing
status: stable
groma:
  id: catering-pricing
  parent: web-app
  code:
    - scanner: typescript
      file: lib/catering-pricing.ts
    - scanner: typescript
      file: lib/catering-data.ts
  technology: TypeScript
description: The catering menu and the server-side price check.
---

Holds the catering items and sizes and turns a cart into a trusted total, so a changed price in the browser can't change what we record.
