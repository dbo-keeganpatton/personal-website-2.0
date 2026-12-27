# AGENTS.md

Guide for AI agents (and humans) picking up work on Keegan Patton's personal site (https://keeganpatton.dev).
Keep this file current: if you change structure, tooling or conventions, update it in the same change.

## What this is
A small Next.js site: a one-page résumé/portfolio (`/`), a markdown blog (`/blog`, `/blog/[slug]`), an RSS feed, sitemap/robots,
and a contact-form API that sends email. Dark theme, emerald accents, mono labels. No database, no CMS: posts are files.

## Stack
- Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict), Tailwind CSS 4 (via `@tailwindcss/postcss`).
- Blog: `gray-matter` (front matter) + `remark` + `remark-html`. Contact form: `react-hook-form` + `nodemailer`.
- Output mode `standalone` (`next.config.ts`), shipped as a Docker image to Heroku (container stack) by GitHub Actions on push to `main`.
- Dev environment: a Nix flake exists (`flake.nix`) but is a stub; just use Node 20.9+ and npm. `package-lock.json` is committed.

## Commands
```bash
npm install
npm run dev      # next dev --turbopack, http://localhost:3000
npm run build    # next build --turbopack (also type-checks); must pass before merging
npm run lint     # eslint (next core-web-vitals + typescript); must pass
npm start        # serve the production build
```
There is no test suite. Verification = `npm run lint` + `npm run build` + eyeballing the page in `npm run dev`.

## Layout
| Path | Purpose |
|---|---|
| `app/page.tsx` | Home: sticky `Sidebar` (left) + `Jobs` and `Projects` (right) |
| `app/blog/page.tsx` | Blog index (lists `getAllPosts()`) |
| `app/blog/[slug]/page.tsx` | Post page: static params + metadata (OpenGraph article) from front matter; renders HTML inside `.prose-blog` |
| `app/feed.xml/route.ts`, `app/sitemap.ts`, `app/robots.ts` | RSS, sitemap, robots; both feed and sitemap are generated from `getAllPosts()`; base URL is hard-coded `https://keeganpatton.dev` |
| `app/api/email/route.tsx` | Contact form endpoint: validation, length caps, in-memory rate limit (5/hr/IP), nodemailer. Env: `APPEMAIL`, `APPPASSWORD` (never commit) |
| `app/api/chat/route.ts` | Chat proxy (`GET` = feature-flag probe; `POST` = chat): validates `{message}` (1..1000), in-memory rate limit (20/hr/IP, LRU-capped at 10k IPs), 8 KB body cap, `Cache-Control: no-store` on every response, forwards to the agent service (`AGENT_SERVICE_URL`/`/v1/chat`, Bearer key, `X-Client-IP`, cookie `agent_session` as `session`), streams the SSE body through, 60s upstream timeout. Upstream 429 passes through; everything else -> friendly 503. Never logs message text/answers. Contract: `agent_engineering_testing/docs/api-contract.md` |
| `app/layout.tsx`, `app/globals.css` | Root layout/metadata (mounts `ChatWidget`, which self-disables via `GET /api/chat`); global styles incl. `.prose-blog` typography for posts |
| `utils/season.ts`, `app/season.css`, `components/SeasonDecor.tsx`, `public/season/` | Date-scheduled seasonal themes (Christmas, New Year's); see "Seasonal themes" below |
| `components/` | `Sidebar`, `Jobs`, `Projects` + `Project1..7` (modal content; diagrams are hand-written SVGs in `public/`), `ProjectModal`, `EmailModal`, `CursorGlow`, `ScrollReveal`, `ChatWidget` (floating AI chat panel; client component, plain-text rendering, manual SSE parsing; final answer announced once via an sr-only live region, not streamed) |
| `posts/*.md` | Blog posts. Filename = slug |
| `public/blog/<slug>/` | Images for a post, referenced as `/blog/<slug>/file.ext` |
| `public/` (root) | Images used by project modals, fonts (`public/fonts`) |
| `utils/posts.ts` | Post loading (`getAllPosts`, `getPost`); `utils/send-email.tsx` client-side fetch wrapper; `utils/sse.ts` dependency-free incremental SSE parser used by `ChatWidget` |
| `Dockerfile`, `.github/workflows/deploy.yml` | Build image, push to Heroku registry, release. Deploys on every push to `main` |

## Writing a blog post
1. Create `posts/<slug>.md` with front matter:
   ```yaml
   ---
   title: "Title"
   date: "YYYY-MM-DD"          # string; posts are sorted newest-first by string comparison
   description: "One sentence" # used for meta/OG/RSS; optional but please set it
   tags: ["tag", "another"]
   ---
   ```
2. Body is Markdown, rendered by plain `remark` + `remark-html` (no GFM): **no tables, no task lists, no strikethrough, no raw HTML/JSX.**
   Use `##` headings (the page already renders the title as `<h1>`), lists, blockquotes, fenced code, links, images.
3. Images go in `public/blog/<slug>/` and are referenced as `![alt](/blog/<slug>/name.png)`. Style (border, radius, spacing) comes from `.prose-blog img`.
   Keep files reasonable in size and always write meaningful alt text.
4. Voice of existing posts (`posts/honda-afford.md`): first person, casual, story-driven, honest about mistakes, short sections with punchy headings.
5. Check with `npm run dev` (`/blog` and `/blog/<slug>`), then `npm run build`.

Existing posts: `hello-universe` (intro), `honda-afford` (car repair), `development-factory` (game dev log: the factory concept + Shuv-It & Co.), `site-agent` (building the chat assistant).

## Seasonal themes
- `utils/season.ts` holds the schedule (US Central, start included, end not) and the inline script that the layout puts in `<head>`.
  The script sets `data-season` on `<html>` in the visitor's browser, so themes change on their dates with no deploy and pages stay prerendered.
- `app/season.css` styles each season off that attribute. With no `data-season` nothing in it applies and the site looks as usual.
- Seasons: `christmas`, `new-year`, `valentines`, `st-patricks`, `easter`, `july-4`. Only Christmas and New Year's change the greeting text; the rest are visual only.
- Schedule is hand-listed (Easter moves; offset is -06:00 in winter, -05:00 from mid-March): Christmas/New Year's 2026-27, then Valentine's (Feb 10-14),
  St. Patrick's (Mar 14-17), Easter (Mon before through Easter Monday) and July 4th (Jun 30-Jul 5) for 2027 and 2028. Add rows to extend; first match wins.
- Art is pixel-style SVG in `public/season/` (falling layers `*-far/mid/near`, garland `*-a/b`, a hat on the "K", `burst*.svg`). Each new season's accent palette
  overrides the `--color-emerald-*` vars plus `--season-*` vars (blog links, code, borders) in `season.css`.
- Preview a theme from the browser console: `document.documentElement.dataset.season = 'valentines'` (or any name above).

## Conventions
- 4-space indentation, mostly no semicolons (match the surrounding file), single quotes, `@/` import alias.
- Server components by default; add `'use client'` only when needed (state, effects, handlers).
- Styling is Tailwind utility classes inline; shared prose styles live in `globals.css`. Palette: slate text, emerald accents, `font-mono` small uppercase labels.
- Accessibility matters: skip link exists in the layout, keep `aria-hidden` on decorative glyphs, keep alt text, preserve focus styles.
- Keep dependencies minimal; don't add one without a reason.
- Never commit secrets (`.env*`, app passwords, agent key). Contact-email credentials (`APPEMAIL`, `APPPASSWORD`) and chat config (`AGENT_SERVICE_URL`, `AGENT_SERVICE_KEY`) are Heroku config vars.
- Commit style so far: short lowercase messages. Deploy happens on push to `main`, so treat `main` as production.

## Known quirks / gotchas
- `README.md` is the public overview (screenshots in `docs/screenshots/`, Mermaid architecture diagrams); this file is the working guide. If you change the chat or email flow, env vars or deploy, update the README diagrams too.
- The Dockerfile copies only `package.json` before `npm install` (not the lockfile), so production installs can drift from `package-lock.json`.
- The rate limiters (email and chat) are in-memory (reset on dyno restart, not shared across instances).
- Chat feature flag: `ChatWidget` is mounted unconditionally in the layout, so pages stay prerendered/static. On mount it does one same-origin `GET /api/chat`
  (`{ enabled }`, `no-store`; true only when `AGENT_SERVICE_URL` and `AGENT_SERVICE_KEY` are both set; never contacts the agent service) and renders nothing unless `enabled: true`.
  With the vars unset, `POST /api/chat` returns 503 `unavailable`. Tradeoff: the small widget bundle ships to every visitor and each page load costs one tiny GET, in exchange for static pages.
  Don't read these env vars in the layout or call `connection()`/`force-dynamic` there: that makes every page (including blog posts, which run remark) render per request.
- `/api/chat` takes the LAST `X-Forwarded-For` entry as the client IP (Heroku's router appends the real address; earlier entries are client-supplied). `/api/email` still takes the first (spoofable) entry.
- The last-`X-Forwarded-For`-entry choice assumes Heroku's router is the only proxy in front of the app. If a CDN (Cloudflare etc.) is ever added, every visitor would share the CDN's address (one shared rate-limit bucket) and the choice must be revisited.
- Chat never logs message text or answers; only outcome/status/latency. Keep it that way.
- Post `date` is parsed with `new Date(...)` and displayed in UTC; use ISO `YYYY-MM-DD`.
- `posts.ts` throws if `posts/` is missing or a slug file doesn't exist; there is no draft mechanism (any `.md` in `posts/` is published on deploy).
  To hold back a draft, keep it on a branch or outside `posts/`.

## Related work (outside this repo)
Keegan runs a local "game factory" (`~/Dev/factories/game_factory`, private) that produces games with agents; the dev log post
`development-factory` is about it. Do not link or leak private repo details beyond what the post already says.
