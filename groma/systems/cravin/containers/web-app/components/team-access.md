---
type: C4 Component
title: Team access
status: stable
groma:
  id: team-access
  parent: web-app
  code:
    - scanner: react
      file: app/admin/team/page.tsx
    - scanner: typescript
      file: app/admin/team/page.tsx
    - scanner: typescript
      file: app/admin/team/actions.ts
    - scanner: react
      file: app/admin/team/InviteForm.tsx
    - scanner: typescript
      file: app/admin/team/InviteForm.tsx
      symbol: InviteForm
    - scanner: react
      file: app/admin/team/UserRow.tsx
    - scanner: typescript
      file: app/admin/team/UserRow.tsx
      symbol: UserRow
    - scanner: react
      file: app/admin/team/WelcomeMessage.tsx
    - scanner: typescript
      file: app/admin/team/WelcomeMessage.tsx
      symbol: WelcomeMessage
    - scanner: typescript
      file: lib/welcome-message.ts
  technology: React
description: Invite staff and set each person's role.
---

Owners invite people, choose their role (owner, HR manager, catering manager) and send a welcome note.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [app/admin/team/page.tsx](../../../../../../app/admin/team/page.tsx) | [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | Saves roles | Staff connection |
