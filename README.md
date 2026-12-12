# JobPilot

ATS-friendly resumes tailored to every job description, a review queue so nothing is sent without your
approval, and a pipeline that tracks every application. It runs as a responsive web app and installs
on phones as a PWA.

## Monorepo

```
apps/web          Next.js 16 app (App Router, Server Actions, PWA)
packages/core     Domain schemas (Zod), status state machine, skill normalization, source detection
packages/ats      JD parser, ATS scorer, fact-preserving tailor, AI tailoring draft/merge, tailoring validator
packages/writer   Claude writing tools (cover letters, answers, referrals, interview prep, LinkedIn) + fact-check
supabase/         SQL migrations (RLS on every table) + PGlite tests that run them for real
```

## Setup

1. **Create a Supabase project** at supabase.com.
2. **Apply the schema:**
   ```bash
   supabase link --project-ref <your-ref>
   supabase db push
   ```
3. **Configure auth** in the Supabase dashboard → Authentication:
   - URL configuration: Site URL = your app URL, and add `<app-url>/auth/callback**` to Redirect URLs.
   - Providers: Email is on by default. To enable Google, add an OAuth client from Google Cloud Console.
4. **Set environment variables:** `cp apps/web/.env.example apps/web/.env.local`, then fill in the keys.
   `ANTHROPIC_API_KEY` is optional. It turns on AI tailoring, and **Import from resume** on the profile page, which
   reads a PDF or Word resume with Claude and prefills the editor. The file is sent to Anthropic for parsing and
   isn't stored; nothing is saved until you review the form and press Save.
5. **Run:**
   ```bash
   npm install
   npm run dev        # http://localhost:3000
   ```

To deploy, import the repo into Vercel with root directory `apps/web` and the same env vars. Update the Site URL and redirect URLs in Supabase to match.

## Checks

```bash
npm run typecheck && npm run lint && npm test
```

`npm test` runs the real migration on Postgres (PGlite) and verifies:
- RLS isolation between users
- forged cross-user inserts are rejected
- OAuth token ciphertext can't be read
- storage folders are scoped per user
- applications can't reach "submitting"/"applied" without approval

## How tailoring stays honest

The tailor may **reorder and reword**, but `validateTailoring` (packages/ats) rejects any resume that does any of these:
- changes an employer, title or date
- adds an employer, project or education entry that isn't in your profile
- lists a skill not backed by your profile, or mentions one in the summary or a bullet
- introduces a number that isn't in your original bullets (or, for the summary, anywhere in your profile)

### AI tailoring with Claude

Set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`, default `claude-opus-5-5`) to turn it on.
Claude never writes the whole resume: it returns a small draft (summary, skill order, reworded bullets
and project order, keyed by your profile's entry ids) as structured JSON. JobPilot merges that draft
into your profile itself, so your name, contact details, employers, titles, dates and education always
come from the profile. The merged resume then goes through the same `validateTailoring` guardrail. If it
fails, Claude gets the issues back for one more try; if that fails too, or the API is unreachable, the
deterministic tailor is used and the job page says why.

Without a key, the deterministic tailor is used. If that ever failed validation, the untailored resume
would be used and the UI says so.

## AI writing tools

Under **Writing** in the nav, and on each job page. All of them need `ANTHROPIC_API_KEY` on the server.

- **Cover letters** per job, in a chosen tone, editable and saved.
- **Screening-answer bank**: draft answers to application questions, fill any `[placeholders]`, save and reuse. Saved answers feed later drafts.
- **Referral contacts** per job with outreach status (not contacted, drafted, sent, replied, referred, declined) and Claude-drafted requests for LinkedIn notes, LinkedIn messages or email. JobPilot never sends them; you copy and send.
- **Interview prep** per job: likely questions with tips, STAR stories built from your own bullets, a brief on what the posting asks for and honest gaps, plus a text mock interview with feedback.
- **LinkedIn rewrite**: three headlines and an About section for your target roles.

The same honesty rule as tailoring applies. `checkGrounding` (packages/writer) flags any number or recognised skill that isn't in your profile; a failing draft is regenerated once with the issues listed, and anything still unbacked is shown as a warning next to the draft.

## Security model

- Every query runs with the user's session, so Postgres RLS enforces ownership. The service-role key is used only for the audit log and (soon) encrypted OAuth tokens.
- The `applications` status guard trigger lives in the database itself, so even a buggy client can't skip approval.
- Strict security headers (CSP, HSTS, frame-ancestors none), Zod validation on every server action, open-redirect-safe auth callbacks, and POST-only sign-out.

## Roadmap

| Phase | Status |
|---|---|
| 1. Monorepo, auth, schema + RLS, responsive shell, PWA | ✅ |
| 2. Profile editor, ATS-safe resume + PDF export (print), resume upload (PDF/DOCX) with AI prefill | ✅ |
| 3. JD input, tailoring, ATS score before/after, review queue, pipeline | ✅ (deterministic tailor) |
| 4. AI tailoring (Claude), validated by the same guardrail | ✅ |
| 5. Gmail/Outlook connect: send email applications, auto-track replies | planned |
| 6. Browser extension: save jobs from LinkedIn/Naukri, autofill ATS forms (you click Submit) | planned |
| 7. Company watchlist discovery (Greenhouse/Lever/Ashby public APIs), notifications | planned |

LinkedIn and Naukri don't offer public apply APIs and prohibit automated submission. JobPilot uses
assisted apply (autofill + your click) to keep your accounts safe.
