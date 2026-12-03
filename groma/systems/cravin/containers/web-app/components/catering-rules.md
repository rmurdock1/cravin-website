---
type: C4 Component
title: Catering rules
status: stable
groma:
  id: catering-rules
  parent: web-app
  code:
    - scanner: typescript
      file: lib/catering.ts
    - scanner: typescript
      file: lib/catering-server.ts
  technology: TypeScript
description: Shared stage names, badges, money formatting and settings.
---

The vocabulary every catering screen uses: the stages, sources, lost reasons, the needs-reply and event-soon badges, and how settings are read.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/catering.ts](../../../../../../lib/catering.ts) | [lib/business-days.ts](../../../../../../lib/business-days.ts) | Uses business hours | Import |
