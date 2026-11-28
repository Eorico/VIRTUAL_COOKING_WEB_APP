# Deploying Virtual Cooking Laboratory

A static Vite + React build. No server, no database service — player progress is
kept in the browser via sql.js (WebAssembly SQLite) and `localStorage`.

## Before the first deploy

### Rotate whatever was in `.env`

`.env` was committed to this repository and is still present in git history
(commit `589c3f3`). It is untracked now and ignored going forward, but
untracking does not erase history.

Nothing in `src/` reads an environment variable, so the app does not need it —
but if that file ever held a real key, token or password, **treat it as
exposed and rotate it.** If the GitHub repo is public, treat it as exposed
regardless of how briefly it was up.

To purge it from history (rewrites commits — coordinate with anyone who has
cloned the repo):

```bash
git filter-repo --invert-paths --path .env
```

## Vercel

The repo already contains `vercel.json`, so the dashboard needs no manual
build settings. Import the GitHub repo and Vercel will detect Vite.

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Install command | `npm install` |
| Node version | 20 or newer (pinned via `engines` in `package.json`) |

There are **no environment variables to set.**

### What `vercel.json` does

- **Rewrites** anything that is not a file or under `/assets/` to
  `index.html`. The app has no router today, but this means a refresh or a
  shared deep link can never 404.
- **Caches** the hashed build output (`/assets/index-*.js|css`) forever, since
  those filenames change whenever the content does.
- **Caches** game artwork and audio for a day with `stale-while-revalidate`.
  These keep stable filenames across deploys, so a long immutable cache would
  leave players looking at old images after an update.
- Sets `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options`.

## Pointing a GoDaddy domain at it

1. In Vercel: **Project → Settings → Domains → Add**, and enter the domain.
   Add both `example.com` and `www.example.com`; Vercel will offer to redirect
   one to the other.
2. Vercel then shows the exact DNS records it wants. **Copy them from that
   screen — do not copy them from any guide, including this one.**

   The shape is an `A` record on `@` for the apex and a `CNAME` on `www`, but
   Vercel's docs state that *each project has its own unique CNAME target*
   (their example is `d1d4fc829fe7bc7c.vercel-dns-017.com`). The older shared
   `cname.vercel-dns.com` value no longer appears in their documentation.
   Vercel's own troubleshooting guidance is to "use the values shown for your
   project rather than copying another project's records".
3. In GoDaddy: **My Products → the domain → DNS → Manage Zones**.
   - Edit the existing `A` record for `@` to the IP Vercel gave you. GoDaddy
     ships a parked `A` record pointing at its own holding page; change that
     one rather than adding a second, or the domain will load the wrong site
     part of the time.
   - Add or edit the `CNAME` for `www`.
   - Leave `MX` records alone if you use email on the domain.
4. Wait for propagation. Vercel documents that records can take **up to 24
   hours** to fully update (48 hours if you switch nameservers instead). In
   practice it is usually minutes. Vercel's Domains panel shows
   **Valid Configuration**
   once it sees the records.
5. HTTPS is automatic — Vercel issues and renews a Let's Encrypt certificate
   once DNS resolves. Nothing to buy or configure at GoDaddy for SSL.

If GoDaddy will not let you set an `A` record on the apex, the alternative is
to change the domain's nameservers to Vercel's and manage DNS there instead.

## Known weight problem

The build is **268 MB**, almost all of it artwork and audio in `public/`:

| Area | Size |
| --- | --- |
| `assets/COOKING PART` | 104 MB |
| `assets/audio` (one MP3) | 57 MB |
| `assets/levels` | 44 MB |
| `assets/ingredients` | 30 MB |
| `assets/tools` | 15 MB |

It will deploy, but the first visit is expensive and Vercel's Hobby plan
includes 100 GB of bandwidth a month — the music alone would exhaust that in
roughly 1,800 plays.

Worth doing before launch, highest value first:

1. **Re-encode `GAME_MUSIC.mp3`.** 57 MB is far beyond what background loops
   need. 128 kbps mono lands around 3–5 MB with no audible difference under
   sound effects:
   ```bash
   ffmpeg -i GAME_MUSIC.mp3 -b:a 128k -ac 1 GAME_MUSIC.opt.mp3
   ```
   The hook already uses `preload="none"`, so the track is only fetched once
   the player interacts — but it is still 57 MB when it does.
2. **Convert the large PNG/JPGs to WebP.** 52 files are over 1 MB. WebP
   typically saves 60–80% on this kind of artwork.
3. **Resize oversized source images.** Several are far larger than they are
   ever displayed — `wooden-panel.png` is 4.4 MB.

None of this blocks a first deploy; it is a cost and first-load concern.
