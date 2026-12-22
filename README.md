# keeganpatton.dev

My personal site: a one-page résumé and project portfolio, a small blog, a contact form, and an "Ask AI" chat that answers
questions about my work. Live at [keeganpatton.dev](https://keeganpatton.dev).

![Home page: intro and contact links on the left, work experience on the right](docs/screenshots/home.png)

## Screenshots

| Project details | Blog post |
|---|---|
| ![Project details window for the AI Site Assistant, with its architecture diagram](docs/screenshots/project-details.png) | ![The Development Factory blog post](docs/screenshots/post.png) |

| Ask AI chat | On a phone |
|---|---|
| ![The Ask AI chat panel open over the home page](docs/screenshots/chat.png) | <img src="docs/screenshots/mobile.png" alt="The home page at phone width" width="260"> |

## Architecture

The site is one Next.js app. Pages are prerendered at build time, and posts are Markdown files in the repo, so there is no
database or CMS. Two API routes do the live work: one sends contact form mail, the other passes chat messages to a separate
service, [personal-website-2.0-agent-service](https://github.com/dbo-keeganpatton/personal-website-2.0-agent-service).

```mermaid
flowchart LR
    V["Visitor's browser"]

    subgraph agent["Agent service: FastAPI on Heroku"]
        A["/v1/chat<br/>LangGraph agent"]
        PG[("Postgres<br/>daily budget")]
        KB[("knowledge/<br/>generated from this site")]
    end

    subgraph site["This repo: Next.js on Heroku"]
        C["/api/chat<br/>20 messages an hour per IP"]
        E["/api/email<br/>5 messages an hour per IP"]
        MD[("posts/*.md")]
        P["Prerendered pages<br/>home, blog, posts"]
        F["RSS feed, sitemap, robots"]
    end

    V -->|chat widget| C
    V -->|contact form| E
    V --> P
    V --> F
    C -->|"Bearer key, streamed reply"| A
    A --> PG
    A --> KB
    A --> AN["Anthropic API"]
    E -->|nodemailer| G["Gmail"]
    MD --> P
    MD --> F
```

### What happens when someone uses the chat

The browser only ever talks to this site. The agent service's URL and key stay on the server, and the conversation token lives
in an `httpOnly` cookie.

```mermaid
sequenceDiagram
    participant B as Browser (ChatWidget)
    participant S as Site (/api/chat)
    participant A as Agent service (/v1/chat)

    B->>S: GET /api/chat
    S-->>B: enabled: true or false
    Note over B: The button only shows when enabled

    B->>S: POST message
    Note over S: Check rate limit, body size and length
    S->>A: message + session, Bearer key, visitor IP

    alt Normal reply
        Note over A: Guard, agent and tools, then output filter
        A-->>S: Event stream: status, delta, done
        S-->>B: Same stream, plus the session cookie
    else Visitor is over the agent service's limit
        A-->>S: 429
        S-->>B: 429, try again in a bit
    else Service down or no reply in 60 seconds
        S-->>B: 503, use the contact form
    end
```

If the agent service is down, only the chat is affected. How the agent itself works is covered in that repo's
[architecture notes](https://github.com/dbo-keeganpatton/personal-website-2.0-agent-service/blob/main/docs/architecture.md).

### Deployment

Every push to `main` goes straight to production.

```mermaid
flowchart TB
    M["Push to main"] --> GH["GitHub Actions: deploy.yml"]
    GH --> D["Build the Docker image (runs next build)"]
    D --> R["Push to Heroku's container registry"]
    R --> H["Release to keeganpatton.dev"]
```

## Stack

- **App:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4
- **Blog:** Markdown with `gray-matter`, `remark` and `remark-html`
- **Contact form:** `react-hook-form` and `nodemailer`
- **Hosting:** Docker on Heroku, deployed by GitHub Actions

## Running it locally

You need Node 20.9 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint
npm run build    # also type-checks
```

The pages work with no configuration. The contact form and the chat need these, in `.env.local`:

| Variable | Used for |
|---|---|
| `APPEMAIL` | Gmail address that sends and receives contact form messages |
| `APPPASSWORD` | Gmail app password for that address |
| `AGENT_SERVICE_URL` | Base URL of the agent service |
| `AGENT_SERVICE_KEY` | Shared key for the agent service |

The chat button stays hidden unless both `AGENT_SERVICE_*` values are set. In production all four are Heroku config vars.

## Where things are

| Path | What's there |
|---|---|
| `app/` | Pages, API routes, RSS feed, sitemap |
| `components/` | Sidebar, jobs, projects and their detail windows, contact form, chat widget |
| `posts/` | Blog posts, one Markdown file each |
| `utils/` | Post loading, contact form request, chat stream parser |
| `public/` | Images, diagrams, fonts |
| `docs/screenshots/` | Images for this README |

To add a post, create `posts/<slug>.md`. It is published on the next push to `main`. The front matter format, conventions and
known quirks are in [AGENTS.md](AGENTS.md).
