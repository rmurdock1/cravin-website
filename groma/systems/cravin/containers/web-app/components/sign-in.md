---
type: C4 Component
title: Sign-in and roles
status: stable
groma:
  id: sign-in
  parent: web-app
  code:
    - scanner: react
      file: app/admin/login/page.tsx
    - scanner: typescript
      file: app/admin/login/page.tsx
      symbol: AdminLoginPage
    - scanner: react
      file: components/admin/LoginForm.tsx
    - scanner: typescript
      file: components/admin/LoginForm.tsx
      symbol: LoginForm
    - scanner: react
      file: app/auth/callback/route.ts
    - scanner: typescript
      file: app/auth/callback/route.ts
      symbol: GET
    - scanner: typescript
      file: middleware.ts
    - scanner: typescript
      file: lib/admin-auth.ts
    - scanner: typescript
      file: lib/roles.ts
    - scanner: react
      file: components/admin/SignOutButton.tsx
    - scanner: typescript
      file: components/admin/SignOutButton.tsx
      symbol: SignOutButton
    - scanner: react
      file: components/admin/IdleLogout.tsx
    - scanner: typescript
      file: components/admin/IdleLogout.tsx
      symbol: IdleLogout
  technology: Supabase Auth, Next.js middleware
description: Google sign-in, session checks and who can open what.
---

Staff sign in with Google. Middleware keeps the session fresh, and each admin page checks the person's role: owners see everything, HR managers see HR, catering managers see catering.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [lib/admin-auth.ts](../../../../../../lib/admin-auth.ts) | [Supabase](../../../../../externals/supabase.md "supabase") | Checks the session | Supabase Auth |
