---
type: C4 Component
title: Business hours and holidays
status: stable
groma:
  id: business-calendar
  parent: web-app
  code:
    - scanner: typescript
      file: lib/business-days.ts
    - scanner: typescript
      file: lib/holidays.ts
  technology: TypeScript
description: Works out store hours, closed days and business-day deadlines.
---

Used for the reply-time limit, the minimum notice for an event, and so reminders only fire while a store is open.
