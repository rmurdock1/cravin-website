---
type: C4 Component
title: Catering board
status: stable
groma:
  id: catering-board
  parent: web-app
  code:
    - scanner: react
      file: app/admin/catering/page.tsx
    - scanner: typescript
      file: app/admin/catering/page.tsx
    - scanner: react
      file: app/admin/catering/StageSection.tsx
    - scanner: typescript
      file: app/admin/catering/StageSection.tsx
      symbol: StageSection
    - scanner: react
      file: app/admin/catering/BadgeList.tsx
    - scanner: typescript
      file: app/admin/catering/BadgeList.tsx
      symbol: BadgeList
    - scanner: react
      file: app/admin/catering/CateringNav.tsx
    - scanner: typescript
      file: app/admin/catering/CateringNav.tsx
      symbol: CateringNav
    - scanner: react
      file: app/admin/catering/loading.tsx
    - scanner: typescript
      file: app/admin/catering/loading.tsx
      symbol: Loading
    - scanner: react
      file: app/admin/catering/Selection.tsx
    - scanner: typescript
      file: app/admin/catering/Selection.tsx
  technology: React server components
description: Every live catering request in one table, with totals, search and bulk moves.
---

Golda's main screen. Requests sit in a table grouped by stage (New to Completed), under summary totals for replies needed, open pipeline, booked amounts and upcoming events. Stage tabs filter the list; old imported orders that nobody has checked yet have their own "Old orders to check" tab, like Spam, so they stay out of the live stages and every total. Search and a Filters menu (store, event dates, needs reply) sit in the header. Flags on each row show only what needs someone: red for overdue, amber for time pressure. Ticking rows swaps the stage tabs for a selection bar that moves them to a stage or marks old orders verified together, through the catering actions.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/page.tsx](../../../../../../app/admin/catering/page.tsx) | [lib/catering.ts](../../../../../../lib/catering.ts) | Applies badges and totals | Import |
| [app/admin/catering/page.tsx](../../../../../../app/admin/catering/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Reads requests | Staff connection |
| [app/admin/catering/Selection.tsx](../../../../../../app/admin/catering/Selection.tsx) | [app/admin/catering/actions.ts](../../../../../../app/admin/catering/actions.ts) | Moves ticked requests | Server actions |
