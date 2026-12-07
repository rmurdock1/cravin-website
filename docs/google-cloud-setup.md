# Google Cloud setup for the catering calendar

This guide sets up the Google side of the catering calendar sync. When it is done, an Admin can connect the catering@cravinjc.com account from **Catering > Settings** on the website, and confirmed orders go on the catering@ Google Calendar.

The same Google project will be used later for email intake (reading the catering@ inbox). This guide only asks for calendar access. Gmail access is added later.

It takes about 20 minutes. Nothing here costs money.

## Before you start

- Use a **cravinjc.com Google Workspace account** that can create Google Cloud projects (the Workspace admin account is the safest choice). Do not use a personal Gmail account.
- Have Netlify open in another tab (site: cravinjc).
- Secrets: the **Client secret** in step 5 is a password. Whoever is driving the browser should not type it anywhere. The person copies it from Google and pastes it into Netlify by hand (step 6).

## 1. Create the project

1. Go to https://console.cloud.google.com and sign in with the cravinjc.com account.
2. Open the project picker at the top of the page and choose **New project**.
3. Project name: `Cravin Catering Tool`.
4. Organization: `cravinjc.com`. Location: `cravinjc.com` (leave as is if it is already filled in).
5. Click **Create**, wait for it to finish, then make sure the new project is selected in the project picker.

## 2. Turn on the APIs

1. Go to **APIs & Services > Library**.
2. Search for **Google Calendar API**, open it and click **Enable**.
3. Optional, for email intake later: also enable **Gmail API** and **Cloud Pub/Sub API**. Turning them on grants nothing by itself; access is only given when catering@ approves it.

## 3. Set up the consent screen

1. Go to **APIs & Services > OAuth consent screen** (it may be called **Google Auth Platform**). Click **Get started** if asked.
2. App name: `Cravin Catering Tool`.
3. User support email: pick the cravinjc.com account you are signed in with.
4. Audience: choose **Internal**. This means only cravinjc.com accounts can use it, and Google does not need to review the app. If Internal is greyed out, you are not signed in with a Workspace account or the project is not under the cravinjc.com organization; go back to step 1.
5. Contact email: the same cravinjc.com address.
6. Agree to the policy and click **Create**.

You do not need to add scopes, test users or a logo. The website asks for exactly what it needs when catering@ connects.

## 4. (Skip) Branding and verification

Internal apps do not need verification. Skip any prompts about publishing or verifying the app.

## 5. Create the OAuth client

1. Go to **APIs & Services > Credentials** (or **Clients** in Google Auth Platform) and click **Create credentials > OAuth client ID** (or **Create client**).
2. Application type: **Web application**.
3. Name: `Cravin website`.
4. Leave **Authorized JavaScript origins** empty.
5. Under **Authorized redirect URIs**, add both of these exactly as written:
   - `https://www.cravinjc.com/api/google/callback`
   - `http://localhost:3000/api/google/callback`
6. Click **Create**.
7. Google shows the **Client ID** and **Client secret**. The secret may only be shown once, so the person (not the browser assistant) should copy both now, or click **Download JSON** and keep the file somewhere safe.

## 6. Add the two values to Netlify (the person does this)

1. In Netlify, open the cravinjc site, then **Site configuration > Environment variables**.
2. Click **Add a variable** and add:
   - Key `GOOGLE_CLIENT_ID`, value: the Client ID (ends in `.apps.googleusercontent.com`).
   - Key `GOOGLE_CLIENT_SECRET`, value: the Client secret. Tick **Contains secret values**.
3. For both, use the same value for all deploy contexts and make sure **Functions** (runtime) is included in the scopes.
4. Save. They take effect on the next deploy.

For testing on a computer, the same two lines go in the project's `.env.local` file.

## 7. Tell Claude it is done

Reply in the Claude Code session with "Google Cloud setup done". Do not paste the Client secret into the chat. The Client ID is fine to share.

## After the website update is live

1. Apply migration `supabase/migrations/0014_google_calendar.sql` in the Supabase SQL editor.
2. On the website, go to **Admin > Catering > Settings > Google Calendar** and click **Connect the catering Google account**.
3. Sign in as **catering@cravinjc.com** (not your own account) and click **Allow**.
4. Back on Settings, click **Sync calendar now**. Every confirmed order from yesterday on is added to the catering@ calendar.
5. To let a store see the calendar: in Google Calendar, signed in as catering@, open the calendar's **Settings and sharing > Share with specific people**, add the store's account and choose **See all event details**. Do not make the calendar public; events include customer phone numbers.

## If something goes wrong

- **"Access blocked: this app is restricted to users within its organization"**: you signed in with an account outside cravinjc.com. Sign in as catering@cravinjc.com.
- **"redirect_uri_mismatch"**: the redirect URI in step 5 does not exactly match. Check for a missing `www`, a trailing slash or `http` instead of `https`.
- **"This app is blocked" or "admin_policy_enforced"**: the Workspace admin has limited third-party apps. In the Google Admin console, go to **Security > Access and data control > API controls > Manage third-party app access**, find `Cravin Catering Tool` and set it to **Trusted**.
- **The Settings page says GOOGLE_CLIENT_ID is not set**: the Netlify variables were added after the last deploy. Trigger a new deploy.
