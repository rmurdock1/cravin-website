# Cravin Jamaican Cuisine website

Next.js 15 site (public pages + `/admin` HR panel) deployed on Netlify, with
Supabase for auth, data and private file storage.

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in the keys (see comments in the file)
npm run dev                  # http://localhost:3000
```

- **The keys point at the live Supabase project.** Anything created locally is
  real production data.
- **Admin sign-in locally:** Google sign-in only returns to localhost if
  `http://localhost:3000/auth/callback` is in Supabase → Authentication → URL
  Configuration → Redirect URLs.
- **Before pushing:** `npm test`, `npm run lint` and `npm run build`. The build
  also runs ESLint and fails on lint errors.
- **Tests** (`npm test`) use Node's built-in runner through `tsx` and cover the
  pure catering logic: business days, cart re-pricing, customer matching, badges.

## Database migrations

SQL migrations live in `supabase/migrations/` and are applied by hand, in order,
in the Supabase SQL editor. Apply a migration **before** merging code that
depends on it.

## Admin roles

| Role | Sees |
|---|---|
| Admin (`owner`) | Everything, including Team Access |
| HR Manager (`hr_manager`) | Job Postings, Applicants, Staff |
| Catering Manager (`catering_manager`) | Catering leads and customers |

Pages check the role (`lib/admin-auth.ts`), and RLS enforces the same split:
`private.is_active_staff()` is HR (owner + hr_manager) and
`private.is_catering_staff()` is catering (owner + catering_manager).

## Catering funnel

Both /catering forms post to `/api/catering/lead` (saved to Supabase, cart
re-priced on the server) **and** to Netlify Forms, and succeed if either lands.
Staff work the leads at `/admin/catering`. Weekly hours come from
`lib/site-data.ts`; one-off closures and settings (minimum notice, response time
limit, alert recipients, review links) live in the `business_closures` and
`catering_settings` tables.

Past Netlify submissions are imported with:

```bash
NETLIFY_AUTH_TOKEN=… NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
  node scripts/import-netlify-catering.mjs --dry-run
```

Drop `--dry-run` to write. It is safe to re-run.

