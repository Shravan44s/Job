import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { NotConfigured } from "@/components/writing/grounding-note";
import { AnswerDrafter, SavedAnswer, type AnswerRow } from "./answers-client";

export const metadata = { title: "Screening answers" };

export default async function AnswersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const query = (q ?? "").trim().slice(0, 100);
  const { supabase } = await requireUser();
  let list = supabase.from("screening_answers").select("id, question, answer, tags, updated_at").order("updated_at", { ascending: false }).limit(200);
  if (query) {
    const like = `%${query.replace(/[%_\\,()]/g, " ")}%`;
    list = list.or(`question.ilike.${like},answer.ilike.${like}`);
  }
  const [{ data: answers }, { data: jobs }] = await Promise.all([
    list.overrideTypes<AnswerRow[], { merge: false }>(),
    supabase.from("jobs").select("id, title, company").order("created_at", { ascending: false }).limit(50),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Screening-answer bank"
        subtitle="Reusable answers to application questions: notice period, why this company, visa, salary and more."
        actions={<ButtonLink href="/writing" variant="secondary">All writing tools</ButtonLink>}
      />
      {!isWriterConfigured() && <NotConfigured />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Card className="h-fit">
          <CardTitle className="mb-4">Draft a new answer</CardTitle>
          <AnswerDrafter jobs={jobs ?? []} />
        </Card>
        <div className="space-y-4">
          <form className="flex gap-2" role="search">
            <Input name="q" defaultValue={query} placeholder="Search saved answers" aria-label="Search saved answers" />
          </form>
          {(answers ?? []).length === 0 ? (
            <p className="text-sm text-muted">{query ? "No answers match." : "No saved answers yet. Draft one, edit it, and save it here."}</p>
          ) : (
            answers!.map((a) => <SavedAnswer key={a.id} row={a} />)
          )}
        </div>
      </div>
    </div>
  );
}
