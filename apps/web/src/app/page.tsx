import { ArrowRight, CheckCircle2, FileText, Gauge, Inbox, Search, ShieldCheck, Smartphone } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { ScoreRing } from "@/components/score-ring";

const features = [
  { icon: FileText, title: "Tailored for every JD", body: "Reorders and rewrites your resume for each job description using only facts from your profile. Nothing invented." },
  { icon: Gauge, title: "ATS score, before & after", body: "See which required skills and keywords you're missing, and how much tailoring improves the match." },
  { icon: Search, title: "Jobs from everywhere", body: "Company career portals (Greenhouse, Lever, Ashby…), LinkedIn and Naukri via the browser extension, and job-alert emails." },
  { icon: CheckCircle2, title: "You approve every application", body: "A review queue shows how many jobs, which roles, and whether each resume was tailored before anything is sent." },
  { icon: Inbox, title: "Inbox-aware tracking", body: "Connect Gmail or Outlook to apply by email and automatically move applications when recruiters reply." },
  { icon: ShieldCheck, title: "Private by design", body: "Your data is isolated at the database level, tokens are encrypted, and you can export or delete everything." },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-5">
      <header className="flex h-16 items-center justify-between">
        <span className="flex items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-7" /> JobPilot
        </span>
        <nav className="flex items-center gap-2">
          <ThemeToggle className="grid size-9 place-items-center rounded-xl hover:bg-fg/5" />
          <ButtonLink href="/login" variant="secondary" size="sm">Sign in</ButtonLink>
        </nav>
      </header>

      <section className="grid items-center gap-12 py-16 md:grid-cols-2 md:py-24">
        <div>
          <span className="glass inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs text-muted">
            <Smartphone className="size-3.5" aria-hidden /> Works on web, mobile & desktop
          </span>
          <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Land more interviews with resumes <span className="text-brand">tailored to every job</span>.
          </h1>
          <p className="mt-5 max-w-lg text-lg text-muted">
            Upload your resume once. JobPilot finds roles, rewrites your resume for each description so it gets
            past applicant-tracking systems, and queues applications for your one-tap approval.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/login" size="lg">
              Get started free <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="#how" variant="secondary" size="lg">How it works</ButtonLink>
          </div>
        </div>

        <Card className="relative mx-auto w-full max-w-md p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted">Senior Frontend Engineer</p>
              <p className="font-semibold">Acme Payments · Bengaluru</p>
            </div>
            <span className="rounded-full bg-brand-solid px-2.5 py-0.5 text-xs font-medium text-on-brand">Tailored ✓</span>
          </div>
          <div className="mt-6 flex items-center justify-around">
            <div className="text-center">
              <ScoreRing score={54} size={88} label="Before" />
            </div>
            <ArrowRight className="size-5 text-muted" aria-hidden />
            <div className="text-center">
              <ScoreRing score={91} size={112} label="After" />
            </div>
          </div>
          <ul className="mt-6 space-y-2 text-sm">
            {["React, TypeScript, Next.js matched", "Payments experience surfaced first", "Missing: GraphQL (nice-to-have)"].map((t, i) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className={i === 2 ? "size-4 text-muted" : "size-4 text-brand"} aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section id="how" className="grid gap-4 pb-24 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon: Icon, title, body }) => (
          <Card key={title} className="transition hover:-translate-y-0.5 hover:shadow-lg">
            <div className="mb-3 grid size-10 place-items-center rounded-xl bg-brand/12 text-brand">
              <Icon className="size-5" aria-hidden />
            </div>
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-1.5 text-sm text-muted">{body}</p>
          </Card>
        ))}
      </section>

      <footer className="border-t border-border py-8 text-center text-xs text-muted">
        © {new Date().getFullYear()} JobPilot. We never submit an application without your approval.
      </footer>
    </div>
  );
}
