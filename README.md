# Job Hub

Run your job search on two tracks, **AI jobs** and **Front-end jobs**, from one place. It's a dark-mode web app for you and an assistant who applies for you.

- `apps/web`: React 19, Vite, Tailwind v4 and React Router
- `apps/server`: Node/Express API, JSON-file storage (`apps/server/data/db.json`) and the job scrapers

## Run

```bash
npm install
npm run dev        # API on :4000 (set API_PORT to change it), web on http://localhost:5173
```

Production-ish: `npm run build && npm start` serves everything from http://localhost:4000.

The first visit asks you to create the **owner** account. Add your assistant later under Settings → Team.

## What's inside (each track has its own copy)

- **Job Scout**: jobs pulled every 2 hours, scored against your CV, with editable match rules. Filter by **platform** (Mercor, micro1, Turing…) or by source. Use Apply, Save, Log applied or Hide on each one, and open a job to read its full description and draft a cover letter.
- **Applications**: a drag-and-drop board (Applied → Assessment → Interview → Offer), a list view, follow-up reminders, the CV used, and a stage history.
- **Job Sites**: a store-keep per platform, in **Nigerian** and **Non-Nigerian** tabs. Each site has links, a hints checklist, notes, an **Updates** tab (its X account, quick X searches, pinned updates and, with an X API token, its latest posts), an assessments log and an earnings log.
- **Info Bank**: profile, ready answers, assistant notes, **CV versions** (pick the default CV per track) and **Generated drafts**: every cover letter, answer and pitch is kept there and can be edited.
- **Earnings**: a monthly chart and per-site totals, in USD or NGN.

Shared across both tracks:

- **Overview**: matches, applications in progress, follow-ups due and recent activity.
- **Activity**: who did what, and when, for both you and your assistant.
- **Settings**:
  - Sources: Telegram channels; the MyRemoteJobs, Remotive, Jobicy, Himalayas, Remote OK and We Work Remotely boards; and AI platforms' own careers pages (Ashby, Greenhouse or Lever).
  - X updates: an optional X API bearer token to pull each site's latest posts.
  - Telegram alerts: create a bot with @BotFather, then paste its token and your chat ID.
  - Claude API key: set it here or with the `ANTHROPIC_API_KEY` env variable. Without a key, drafts fall back to templates.
  - Team.
  - Password.

v1 data was migrated automatically. The original file is kept at `apps/server/data/db.v1-backup.json`.

## Deploy (Render free plan + free Postgres)

1. Create a free Postgres database at [neon.tech](https://neon.tech) and copy its connection string.
2. On Render, create a Web Service from this repo (build `npm ci && npm run build`, start `npm start`), or use the Blueprint in `render.yaml`.
3. Set environment variables: `DATABASE_URL` (the Neon string), `SETUP_CODE` (any secret), `NODE_VERSION=20`.
4. Open the site, enter the setup code and create your owner account. To bring local data over: local Settings → Download backup, live Settings → Restore from file.

Without `DATABASE_URL` the server saves to `apps/server/data/db.json` (or `DATA_DIR`).
