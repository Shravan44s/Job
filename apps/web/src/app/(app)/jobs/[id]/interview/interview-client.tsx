"use client";
import { useActionState, useState, useTransition } from "react";
import { Loader2, RotateCcw, Send, Sparkles } from "lucide-react";
import type { PracticeMessage, PracticeTurn } from "@jobpilot/writer";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { generateInterviewPrep, practiceInterview, type PrepState } from "../write-actions";

export function GeneratePrep({ jobId, label, variant = "primary" }: { jobId: string; label: string; variant?: "primary" | "secondary" }) {
  const [state, action, pending] = useActionState<PrepState, FormData>(generateInterviewPrep.bind(null, jobId), {});
  return (
    <form action={action} className="flex flex-col items-center gap-2 sm:items-end">
      <Button type="submit" variant={variant} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
        {pending ? "Building… (up to a minute)" : label}
      </Button>
      {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
    </form>
  );
}

type Entry = PracticeMessage & { feedback?: PracticeTurn["feedback"] };

export function PracticeChat({ jobId }: { jobId: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [answer, setAnswer] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const run = (next: Entry[]) =>
    start(async () => {
      setError(undefined);
      const res = await practiceInterview(jobId, next.map(({ role, text }) => ({ role, text })));
      if (!res.turn) {
        setError(res.error);
        return;
      }
      const turn = res.turn;
      // Feedback belongs to the candidate's last answer.
      const withFeedback = next.map((e, i) => (i === next.length - 1 && e.role === "candidate" ? { ...e, feedback: turn.feedback } : e));
      setEntries(turn.nextQuestion ? [...withFeedback, { role: "interviewer", text: turn.nextQuestion }] : withFeedback);
      setDone(turn.done || !turn.nextQuestion);
      setAnswer("");
    });

  if (entries.length === 0) {
    return (
      <div className="space-y-2">
        <Button onClick={() => run([])} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Start practice
        </Button>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="space-y-3">
        {entries.map((e, i) => (
          <li key={i} className={cn("space-y-2", e.role === "candidate" && "pl-6")}>
            <div className={cn("whitespace-pre-wrap rounded-xl px-4 py-3 text-sm", e.role === "interviewer" ? "bg-fg/6" : "bg-brand/10")}>
              <p className="mb-1 text-xs font-medium text-muted">{e.role === "interviewer" ? "Interviewer" : "You"}</p>
              {e.text}
            </div>
            {e.feedback && (
              <div className="rounded-xl border border-border px-4 py-3 text-sm">
                <p className="mb-2 flex items-center gap-2 font-medium">
                  Feedback <Badge tone={e.feedback.score >= 4 ? "success" : e.feedback.score >= 3 ? "warning" : "danger"}>{e.feedback.score}/5</Badge>
                </p>
                {e.feedback.strengths.length > 0 && (
                  <ul className="list-disc pl-4 text-muted">{e.feedback.strengths.map((s, j) => <li key={j}>{s}</li>)}</ul>
                )}
                {e.feedback.improve.length > 0 && (
                  <>
                    <p className="mt-2 text-xs font-medium">To improve</p>
                    <ul className="list-disc pl-4 text-muted">{e.feedback.improve.map((s, j) => <li key={j}>{s}</li>)}</ul>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>

      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {done ? (
        <Button variant="secondary" onClick={() => { setEntries([]); setDone(false); }}>
          <RotateCcw className="size-4" aria-hidden /> Start over
        </Button>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (answer.trim()) run([...entries, { role: "candidate", text: answer.trim() }]);
          }}
        >
          <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} maxLength={4000} placeholder="Type your answer…" aria-label="Your answer" />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || !answer.trim()}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} Answer
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => run([...entries, { role: "candidate", text: "I'd like to stop here." }])}>
              End interview
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
