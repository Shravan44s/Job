import Link from "next/link";
import { ArrowRight, Briefcase, CheckCircle2, Circle, Plus, Send, Sparkles, TrendingUp } from "lucide-react";
import type { ApplicationStatus } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/pipeline";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { TrackingReminders } from "@/components/tracking-reminders";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const { supabase, user } = await requireUser();
  const [profile, apps, resumes] = await Promise.all([
    getProfile(supabase),
    supabase.from("applications").select("status").overrideTypes<{ status: ApplicationStatus }[], { merge: false }>(),
    supabase.from("resumes").select("ats_score, base_score").eq("kind", "tailored").overrideTypes<{ ats_score: number | null; base_score: number | null }[], { merge: false }>(),
  ]);

  const statuses = apps.data ?? [];
  const count = (...s: ApplicationStatus[]) => statuses.filter((a) => s.includes(a.status)).length;
  const scored = (resumes.data ?? []).filter((r) => r.ats_score != null && r.base_score != null);
  const avgGain = scored.length
    ? Math.round(scored.reduce((sum, r) => sum + (r.ats_score! - r.base_score!), 0) / scored.length)
    : null;

  const stats = [
    { label: "Jobs saved", value: statuses.length, icon: Briefcase, href: "/jobs" },
    { label: "Awaiting review", value: count("queued"), icon: Send, href: "/review" },
    { label: "Applied", value: count("applied", "interview", "offer", "rejected"), icon: CheckCircle2, href: "/applications" },
    { label: "Interviews", value: count("interview", "offer"), icon: Sparkles, href: "/applications" },
  ];

  const steps = [
    { done: Boolean(profile && profile.experience.length > 0 && profile.skills.length >= 5), label: "Complete your profile", href: "/profile" },
    { done: statuses.length > 0, label: "Add your first job description", href: "/jobs/new" },
    { done: count("queued", "approved", "submitting", "applied", "interview", "offer", "rejected") > 0, label: "Queue a tailored application for review", href: "/jobs" },
    { done: count("applied", "interview", "offer", "rejected") > 0, label: "Approve and submit your first application", href: "/review" },
  ];
  const firstName = profile?.fullName.split(" ")[0] ?? user.email?.split("@")[0];

  return (
    <>
      <PageHeader
        title={`Hi ${firstName} 👋`}
        subtitle="Here's where your job search stands."
        actions={<ButtonLink href="/jobs/new"><Plus className="size-4" aria-hidden /> Add job</ButtonLink>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, href }) => (
          <Link key={label} href={href}>
            <Card className="transition hover:-translate-y-0.5 hover:shadow-md">
              <Icon className="mb-3 size-5 text-brand" aria-hidden />
              <p className="text-3xl font-semibold tabular-nums">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </Card>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <TrackingReminders supabase={supabase} />
        {steps.some((s) => !s.done) && (
          <Card>
            <CardTitle>Get started</CardTitle>
            <ol className="mt-4 space-y-1">
              {steps.map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className="flex items-center gap-3 rounded-xl p-2 text-sm transition hover:bg-fg/5">
                    {s.done ? <CheckCircle2 className="size-5 text-success" aria-hidden /> : <Circle className="size-5 text-muted" aria-hidden />}
                    <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
                    {!s.done && <ArrowRight className="ml-auto size-4 text-muted" aria-hidden />}
                  </Link>
                </li>
              ))}
            </ol>
          </Card>
        )}

        <Card className="flex flex-col justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><TrendingUp className="size-4 text-success" aria-hidden /> Tailoring impact</CardTitle>
            {avgGain != null ? (
              <p className="mt-4 text-sm text-muted">
                Tailoring has raised your ATS match by an average of{" "}
                <span className="text-2xl font-semibold text-fg tabular-nums">{avgGain >= 0 ? "+" : ""}{avgGain}</span> points across {scored.length} job{scored.length === 1 ? "" : "s"}.
              </p>
            ) : (
              <p className="mt-4 text-sm text-muted">Add a job description to see how much tailoring improves your match.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
