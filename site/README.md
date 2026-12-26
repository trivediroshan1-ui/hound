# Hound web — houndchallenge.net

A small, static (no build step) site. The home page is a day in the life of
Scout, the hound: a 3D world fixed behind the page, with the words over it, a
chapter a stop (see "The home page's 3D world" below). After the walk come the
promo tour, the guide, What's new and Hound Legends, and real sign-up/log-in
against the same Supabase project the mobile app uses. Not a preview of the
app: an account created here is a real account, the same one the app signs in
with once it's installed.

It is a completely separate, hand-written site: no shared code with `mobile/`,
deliberately kept lightweight rather than reusing the Expo app's web build. Its
colours, and Scout's coats, are copied by value from the app. See
`mobile/README.md`'s own note on this tradeoff if you're wondering why.

## The home page's 3D world

| File | What it is |
|---|---|
| `index.html`, `home.css`, `home.js` | The words, their look, and the scrolling, clock, coats and pause button |
| `world/world.js` | The parts: maths, the trail, the light by time of day, the shaders, the props, Scout's bones and poses |
| `world/stage.js` | The camera, what happens at each stop, and the drawing |
| `world/hound.pack`, `world/letters.js` | Scout, and the letters that stand in the grass. Both are generated |
| `media/day/` | A still of each stop, generated: shown while the 3D loads, or instead of it. `share.jpg` is the picture for shared links. `games.mp4` is the clip on the phone at the Games stop, cut from the promo tour. `sound/` is the app's own barks and crickets, played only once someone turns the sound on |
| `media/qr-*.svg` | The codes a visitor on a computer scans, generated. Installs from them are counted as `home-qr` and `get-qr` |
| `robots.txt`, `sitemap.xml` | For search engines. Add a page to the sitemap when you add one to the site |

There is no library. It's WebGL 2 drawn from those two scripts, so it fits the
Content-Security-Policy in `vercel.json` as it is. About 210 KB travels for the
world, most of it Scout, who is packed (`tools/site-world/pack-hound.mjs`)
because Vercel doesn't compress a file of a type it doesn't know.

**To change something:**

- *The words:* `index.html`. Each `<section class="chapter">` is a stop, in order.
- *The light at a stop:* its line in `LIGHT` (`world.js`). *The camera:* its line
  in `CAM` (`stage.js`), `w` for wide screens and `n` for phones.
- *How the camera travels between two stops:* its line in `MOVES` (`stage.js`).
- *What the app would send at each reminder setting:* `PINGS` in `home.js`. The
  titles and times are copied from `mobile/src/goals/hound.ts`; keep them the same.
- *What Scout does there:* `act()` in `stage.js`. *How he sits or lies:* `POSE`
  in `world.js`.
- *Scout's shape:* `tools/site-world/build-hound.mjs`, then
  `node tools/site-world/build-hound.mjs`. *His person:* `Person` in `world.js`.
- After changing how the world looks, `python3 tools/site-world/build-stills.py`.

**It looks after the device.** The words are on screen first and never wait for
the 3D. Sharpness, fur and grass drop a step at a time if frames come slowly,
and a device that still can't keep up gets still pictures that change by
chapter. Nothing is drawn when the tab is hidden or the reader is past the walk.
Reduced motion gets the same stills, and Pause does it for anyone. With no fast
WebGL 2 there's a picture behind each chapter instead (`.flat` in `home.css`).
Add `?3d=1` to try the 3D on a machine without a graphics card.

The Supabase client library (`vendor/supabase-js/`) is vendored locally
rather than loaded from a CDN, same as the root `vendor/` directory's fonts
— see `vendor/supabase-js/README.md` for how to update it.

## 1. Connect it to your Supabase project

Open `config.js` and replace both placeholders with your project's real
values (Supabase dashboard → **Project Settings → API**):

```js
window.HOUND_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabasePublishableKey: 'sb_publishable_...', // or the older "anon" key
};
```

These are the same two values `mobile/.env.example` asks for
(`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) —
public, safe to ship in client-side JS (every table they can reach is
behind Row Level Security). **Never** put your `service_role` key here.

Until this is done, the page still renders — every button and form is
just disabled, with a note saying so, instead of throwing.

## 2. One Supabase dashboard setting: allow this domain

Supabase only lets email-confirmation links and OAuth redirects go back
to domains you've explicitly allowed. In the dashboard:
**Authentication → URL Configuration**, add:

- **Site URL**: `https://houndchallenge.net`
- **Redirect URLs**: `https://houndchallenge.net` (and
  `http://localhost:3000` too, if you want local testing to also work —
  see step 4)

Without this, email sign-up confirmation links and the Google/Facebook
buttons will fail or bounce to the wrong place.

## 3. Enable the providers you want live

- **Email/password** — on by default.
- **Google / Facebook** — each needs enabling under **Authentication →
  Providers** in the dashboard, same as the mobile app already needs
  (see `mobile/README.md`'s own "Facebook Sign-In" / "Google Sign-In"
  sections for the full per-provider checklist — the OAuth app
  credentials are shared between mobile and this site, only the
  redirect URL differs).

  **One extra step Google needs here that mobile's own setup doesn't
  cover**: mobile signs in with the native Google SDK
  (`signInWithIdToken`), which mobile's own README notes needs no
  redirect URI at all. This site instead uses Supabase's standard browser
  OAuth redirect (there's no native SDK on the web) — Google redirects to
  *Supabase's* callback URL first, not straight back to this site, so
  that URL has to be allow-listed on the Google OAuth client or you'll
  hit `Error 400: redirect_uri_mismatch`. In [Google Cloud
  Console](https://console.cloud.google.com/apis/credentials), open the
  **Web application** OAuth client (the one whose Client ID/Secret is
  entered into Supabase's Google provider) and add under **Authorized
  redirect URIs**:
  ```
  https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
  ```
  (`YOUR_PROJECT_REF` is the subdomain in your `config.js`'s
  `supabaseUrl` — `/auth/v1/callback` is Supabase's fixed callback path,
  same for every provider.)
- **Apple** isn't wired up here — per `mobile/README.md`, it still needs
  its own provider configured in the Supabase dashboard first.

## 4. Try it locally

No build step — any static file server works:

```
cd site
python3 -m http.server 3000
```

then open `http://localhost:3000`. (Add `http://localhost:3000` to the
Redirect URLs in step 2 if you want the OAuth buttons to work locally
too, not just once deployed.)

## 5. Deploy to Vercel

From the repo root:

```
npx vercel --cwd site
```

or, in the Vercel dashboard: **New Project** → import this repo → set
**Root Directory** to `site` → deploy. No framework preset, no build
command, no output directory needed — it's plain static files.

Then, **Project Settings → Domains**, add `houndchallenge.net` and
follow Vercel's DNS instructions (a CNAME or A record at your
registrar) to point the domain at it.

## Friend-code invite links (`/f/<code>`)

`f.html`/`f.js` are what a friend code's QR/link (see the mobile app's
FriendsScreen and `mobile/supabase/migrations/0019_friend_codes.sql`)
actually points at — `houndchallenge.net/f/<code>`. `vercel.json`'s
`rewrites` maps that path to `f.html` without changing the URL the
browser shows, so `f.js` reads the code straight out of
`window.location.pathname`.

The page looks the inviter's name up via the `friend_code_owner_name`
RPC (anon-callable on purpose — most visitors have no session yet) and
either offers to add them directly (already signed in) or links to
`index.html?f=<code>#auth`, which redeems the code automatically the
moment sign-up/log-in succeeds (see `app.js`'s `redeemPendingFriendCode`)
rather than sending someone back to the link a second time. That
redemption path only fires on a session that resolves same-page —
if the Supabase project requires email confirmation, clicking the
confirmation email's own link goes through Supabase's redirect first,
which doesn't reliably preserve the `?f=` query param, so that specific
path (sign up with confirmation on, then confirm via email) can lose
the pending code. Confirmed working: an existing account logging in, or
a project with email confirmation off.

## What this page deliberately doesn't do

- **No app experience.** This is sign-up/log-in plus the tester
  instructions — not a web version of Home/Challenges/etc. Once
  signed in, it just confirms the account is ready; it doesn't try to
  show a leaderboard or any real challenge data.
- **No Apple sign-in**, for the same reason the mobile app's own Apple
  button doesn't work yet — see step 3.
- **No design system reuse from `mobile/`.** Colors were copied by
  value once, not imported — this page has no build step and doesn't
  depend on the Expo project at all, so a future palette change in the
  app won't automatically show up here.

## The guide (`/guide`)

`guide.html` is the "Everything you can do in Hound" page: every challenge
type and feature, with where to find it in the app. `hound-guide.pdf` (its
Download the PDF button) is printed from the page, so after changing the
page, print it again: serve this folder (`python3 -m http.server 8780`),
then in Chrome open `http://localhost:8780/guide.html`, Print → Save as PDF,
Letter, background graphics on, scale 85%. The print styles in
`styles.css` turn it black on white and keep each item on one page.

## Maintenance: `status.json`

`status.json` says whether Hound's server is down for maintenance. It's
on this site (Vercel) because it has to stay up when Supabase doesn't.
The app reads it only when it can't reach the server
(`mobile/src/maintenance/maintenance.ts`), and `status.js` shows the same
notice across the top of the home page. Served with no caching
(`vercel.json`).

Normal:

```json
{ "maintenance": false }
```

During maintenance (the time is when it should be back, in UTC):

```json
{ "maintenance": true, "message": "Making Hound faster.", "until": "2026-11-13T02:10:00Z" }
```

Turn it on with a PR before the work, and off with another after.
Admin → Maintenance in the app covers phones that opened Hound since the
window was scheduled; this file covers everyone else.

## Campaign links (which installs came from the site)

`store-links.js`, on every page with a store button, tags each App Store
and Google Play link with a campaign: the page's own (`site-home`,
`site-get`, `site-whats-new`, `site-guide`, `site-invite`,
`site-challenge`), or the one the visit came with. To track a channel,
link to the site with `?c=` and a name of up to 30 letters, digits and
dashes, e.g. `https://houndchallenge.net/get?c=ig-bio`: every store link on
that visit then says `ig-bio`, on both phones.

- iPhone: App Store Connect → Analytics → Acquisition → Campaigns (only
  people who share analytics with developers; a campaign shows once 5
  Apple Accounts have installed through it). The link needs Apple's
  provider token, `APPLE_PT` in `store-links.js` (15499).
- Android: Play Console → Grow users → Acquisition reports, by UTM
  campaign (`utm_source=houndchallenge.net`, `utm_medium=website`, or
  `link` for a `?c=` visit).
