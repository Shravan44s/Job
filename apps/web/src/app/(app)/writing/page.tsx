import Link from "next/link";
import { ArrowRight, BookOpen, FileText, IdCard, ListChecks, Users } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { NotConfigured } from "@/components/writing/grounding-note";

export const metadata = { title: "Writing" };

export default async function WritingHub() {
  const { supabase } = await requireUser();
  const [{ count: answers }, { data: jobs }] = await Promise.all([
    supabase.from("screening_answers").select("id", { count: "exact", head: true }),
    supabase.from("jobs").select("id, title, company").order("created_at", { ascending: false }).limit(8),
  ]);

  const tools = [
    { href: "/writing/answers", icon: ListChecks, title: "Screening-answer bank", body: `Draft and save answers to application questions. ${answers ?? 0} saved.` },
    { href: "/writing/linkedin", icon: IdCard, title: "LinkedIn rewrite", body: "A headline and About section aimed at your target roles." },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Writing" subtitle="Claude drafts from your profile only. Every number and skill is fact-checked, and nothing is sent for you." />
      {!isWriterConfigured() && <NotConfigured />}
      <div className="grid gap-4 sm:grid-cols-2">
        {tools.map(({ href, icon: Icon, title, body }) => (
          <Link key={href} href={href} className="group">
            <Card className="flex h-full items-start gap-4 transition group-hover:bg-fg/5">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Icon className="size-5" aria-hidden /></div>
              <div className="flex-1">
                <h2 className="font-semibold">{title}</h2>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </div>
              <ArrowRight className="size-4 text-muted" aria-hidden />
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardTitle>For a specific job</CardTitle>
        <p className="mt-1 text-sm text-muted">Cover letters, referral requests and interview prep live on each job.</p>
        {jobs && jobs.length > 0 ? (
          <ul className="mt-4 divide-y divide-border">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="min-w-0 truncate text-sm"><span className="font-medium">{j.title}</span> <span className="text-muted">at {j.company}</span></span>
                <span className="flex gap-1 text-xs">
                  <JobLink href={`/jobs/${j.id}/cover-letter`} icon={FileText} label="Cover letter" />
                  <JobLink href={`/jobs/${j.id}/referrals`} icon={Users} label="Referrals" />
                  <JobLink href={`/jobs/${j.id}/interview`} icon={BookOpen} label="Interview" />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted"><Link href="/jobs/new" className="underline">Add a job</Link> to get started.</p>
        )}
      </Card>
    </div>
  );
}

function JobLink({ href, icon: Icon, label }: { href: string; icon: typeof FileText; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:bg-fg/5 hover:text-fg">
      <Icon className="size-3.5" aria-hidden /> {label}
    </Link>
  );
}
