"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { CheckCircle2, CircleAlert, Loader2, Mail, MousePointerClick, ExternalLink } from "lucide-react";
import type { ApplyMethod, JobSource } from "@jobpilot/core";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SOURCE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { approveApplications, removeFromQueue, type ApproveState } from "./actions";

export type QueueItem = {
  id: string;
  jobId: string;
  company: string;
  title: string;
  location: string | null;
  source: JobSource;
  method: ApplyMethod;
  tailored: boolean;
  factChecked: boolean;
  baseScore: number | null;
  score: number | null;
};

const METHOD: Record<ApplyMethod, { label: string; icon: typeof Mail }> = {
  email: { label: "Email", icon: Mail },
  extension: { label: "Autofill", icon: MousePointerClick },
  external: { label: "Company site", icon: ExternalLink },
};

export function ReviewQueue({ items }: { items: QueueItem[] }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(items.map((i) => i.id)));
  const [state, action, pending] = useActionState<ApproveState, FormData>(approveApplications, {});

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allSelected = selected.size === items.length;
  const chosen = items.filter((i) => selected.has(i.id));
  const tailoredCount = chosen.filter((i) => i.tailored).length;
  const scored = chosen.filter((i) => i.score != null);
  const avg = scored.length ? Math.round(scored.reduce((s, i) => s + (i.score ?? 0), 0) / scored.length) : null;

  return (
    <form action={action}>
      {/* Summary: exactly what's about to happen */}
      <Card className="mb-4 grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-2xl font-semibold tabular-nums">{chosen.length}</p>
          <p className="text-xs text-muted">selected to apply</p>
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums">{tailoredCount}/{chosen.length}</p>
          <p className="text-xs text-muted">resumes tailored</p>
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums">{avg ?? "—"}</p>
          <p className="text-xs text-muted">avg ATS score</p>
        </div>
      </Card>

      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          className="text-sm text-brand"
          onClick={() => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)))}
        >
          {allSelected ? "Deselect all" : "Select all"}
        </button>
      </div>

      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {items.map((it) => {
            const M = METHOD[it.method];
            const on = selected.has(it.id);
            return (
              <motion.li key={it.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40 }}>
                <Card className={cn("flex items-center gap-3 p-3 transition sm:p-4", on && "ring-2 ring-brand/50")}>
                  <input
                    type="checkbox"
                    name="ids"
                    value={it.id}
                    checked={on}
                    onChange={() => toggle(it.id)}
                    className="size-5 shrink-0 accent-[var(--brand)]"
                    aria-label={`Select ${it.title} at ${it.company}`}
                  />
                  <div className="min-w-0 flex-1">
                    <Link href={`/jobs/${it.jobId}`} className="block truncate font-medium hover:underline">{it.title}</Link>
                    <p className="truncate text-xs text-muted">
                      {it.company}{it.location ? ` · ${it.location}` : ""} · {SOURCE_LABEL[it.source]}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {it.tailored ? (
                        <Badge tone="success"><CheckCircle2 className="size-3" aria-hidden /> Resume tailored</Badge>
                      ) : (
                        <Badge tone="warning"><CircleAlert className="size-3" aria-hidden /> Not tailored</Badge>
                      )}
                      {it.tailored && !it.factChecked && <Badge tone="warning">Using original resume</Badge>}
                      <Badge><M.icon className="size-3" aria-hidden /> {M.label}</Badge>
                    </div>
                  </div>
                  {it.score != null && (
                    <div className="shrink-0 text-right">
                      <p className="text-lg font-semibold tabular-nums">{it.score}</p>
                      <p className="text-[11px] text-muted tabular-nums">from {it.baseScore}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeFromQueue(it.id)}
                    className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted hover:bg-fg/5"
                  >
                    Remove
                  </button>
                </Card>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      <div className="glass safe-bottom sticky bottom-20 z-20 mt-4 flex items-center justify-between gap-3 rounded-2xl p-3 md:bottom-4">
        <p className="text-sm text-muted">
          {state.error ? <span className="text-danger" role="alert">{state.error}</span> : `Approve ${chosen.length} application${chosen.length === 1 ? "" : "s"}`}
        </p>
        <Button type="submit" disabled={pending || chosen.length === 0}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Approve {chosen.length > 0 ? chosen.length : ""}
        </Button>
      </div>
    </form>
  );
}
