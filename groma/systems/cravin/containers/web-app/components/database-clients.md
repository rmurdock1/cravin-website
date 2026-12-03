---
type: C4 Component
title: Database connections
status: stable
groma:
  id: database-clients
  parent: web-app
  code:
    - scanner: typescript
      file: lib/supabase/server.ts
      symbol: createClient
    - scanner: typescript
      file: lib/supabase/client.ts
      symbol: createClient
    - scanner: typescript
      file: lib/supabase/admin.ts
      symbol: createAdminClient
    - scanner: typescript
      file: lib/supabase/public.ts
      symbol: createPublicClient
  technology: Supabase JS
description: The four ways the app connects to Supabase.
---

A signed-in staff connection that obeys the database's row rules, a browser connection, a public read-only connection, and a server-only service connection used for trusted work such as saving website leads and writing the audit log.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/supabase/server.ts](../../../../../../lib/supabase/server.ts) | [Supabase](../../../../../externals/supabase.md "supabase") | Reads and writes data | Supabase JS |
