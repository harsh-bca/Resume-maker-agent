# ApplyAI

A job-application workbench for one job seeker. Paste a job description and four AI agents work from **your own master resume**:

1. **Resume tailor** audits your resume keyword by keyword, rewrites it honestly and scores it (before and after).
2. **Cover letter** (300 to 400 words).
3. **HR email** (application email and a follow-up).
4. **Interview practice** (10 questions with model answers, gap drill, rapid-fire prep).

Plus:

- **Resume library**: save every tailored resume under its job title (versions, tags, notes, search). Edit, copy, export, or use one as the starting point for a new job.
- **Tracker**: status pipeline (saved, applied, interview, offer, rejected), follow-up dates with overdue highlighting, stats, and all saved outputs per application.
- **Exports**: `.docx` and `.pdf` (single-column, ATS-safe). Rich copy pastes into Word or Gmail with the right font.
- **Profile**: your master resume (paste, or upload PDF/DOCX) and contact details. Nothing is hardcoded.
- ATS scores are **counted in code** from the keyword audit, never trusted from the model's own arithmetic, and always rounded down.

One Node service serves both the API and the web app. Stack: Express 5, PostgreSQL, React 19, Vite, Tailwind 4.

## Run it locally

```bash
npm install
cp .env.example .env      # fill in DATABASE_URL and LLM_API_KEY
npm run dev               # API on :8080, web app on :5173
```

Open http://localhost:5173, go to **Profile**, paste your master resume and save. Then use **Tailor**.

You need a Postgres database. The easiest free option is [Neon](https://neon.tech) (copy the connection string). Tables are created automatically on startup.

## Put it on GitHub and deploy for free

```bash
git init
git add .
git commit -m "ApplyAI"
git branch -M main
git remote add origin https://github.com/<you>/applyai.git   # create an empty repo on GitHub first
git push -u origin main
```

Make the repository **private**. Never commit `.env`.

1. **Database**: create a free Postgres on Neon or Supabase and copy the connection string.
2. **LLM key**: create an API key at [console.groq.com](https://console.groq.com) (or any OpenAI-compatible provider).
3. **Hosting (Render)**: New, Web Service, connect your GitHub repo. `render.yaml` fills in the build and start commands. Add the environment variables `DATABASE_URL`, `LLM_API_KEY` and `APP_PASSWORD`.
4. Open the Render URL and sign in with your `APP_PASSWORD`.

Free-tier notes: a free Render service sleeps after about 15 idle minutes and takes around a minute to wake. Free-tier limits change, so check each provider's pricing page.

A `Dockerfile` is included if you prefer Fly.io, Railway or any container host.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string |
| `LLM_API_KEY` | yes | Provider API key (`GROQ_API_KEY` also works) |
| `APP_PASSWORD` | recommended | Password gate. Without it, anyone with the URL can use your API key |
| `LLM_BASE_URL` | no | Defaults to Groq's OpenAI-compatible endpoint |
| `LLM_MODELS` | no | Comma-separated fallback chain, tried in order |
| `LLM_TIMEOUT_MS` | no | Per-request timeout, default 120000 |
| `SESSION_SECRET` | no | Cookie signing secret (derived from the password if unset) |
| `DATABASE_SSL` | no | Set `true` if your host needs SSL and the URL has no `sslmode` |

## Troubleshooting

- **"A configured model was not found"**: model IDs change. Log in, open `/api/llm/models` to see the live list from your provider, and update `LLM_MODELS`.
- **"Request too large" or rate limits**: free tiers cap tokens per minute. Use a shorter job description or a model with a bigger allowance. Max output per agent is set in `server/src/prompts.ts`.
- **Database errors right after being idle**: serverless Postgres suspends. The app retries 3 times (3, 6, 9 seconds).
- **Uploaded PDF has odd line breaks**: the text is placed in the editor so you can fix it before saving. Scanned (image-only) PDFs are not supported.
- **Job link "Fetch" fails**: many job boards block automated access. Paste the description instead.

## Tests

```bash
npm run typecheck
npm test                  # unit tests: SSE parsing, ATS scoring, resume extraction, export parsing
API_BASE=http://localhost:8080 npm run test:ui   # UI smoke test against a running server
```

## Where things are

- `server/src/prompts.ts`: the four agent prompts (edit these to change behaviour)
- `server/src/ats.ts`: keyword parsing, score maths, resume extraction
- `server/src/llm.ts`: provider client with model fallback and streaming
- `shared/sse.ts`: the buffered stream parser used by both server and browser
- `client/src/pages/`: Tailor, Library, Tracker, Profile
