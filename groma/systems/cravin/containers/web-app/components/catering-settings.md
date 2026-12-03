---
type: C4 Component
title: Catering settings
status: stable
groma:
  id: catering-settings
  parent: web-app
  code:
    - scanner: react
      file: app/admin/catering/settings/page.tsx
    - scanner: typescript
      file: app/admin/catering/settings/page.tsx
    - scanner: react
      file: app/admin/catering/settings/SettingsForms.tsx
    - scanner: typescript
      file: app/admin/catering/settings/SettingsForms.tsx
    - scanner: typescript
      file: app/admin/catering/settings/actions.ts
  technology: React
description: Owner controls for alerts, reply time, closed days and emails.
---

Who gets alerts and reminders, the reply-time limit, minimum notice, store closures, review links and the master switch for all catering emails.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/catering/settings/page.tsx](../../../../../../app/admin/catering/settings/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Saves settings | Staff connection |
