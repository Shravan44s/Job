import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import type { GhostReport } from "@jobpilot/core";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { GHOST_META } from "@/lib/intake";

export function GhostCheck({ report }: { report: GhostReport }) {
  const meta = GHOST_META[report.level];
  const Icon = report.level === "ok" ? ShieldCheck : report.level === "caution" ? AlertTriangle : ShieldAlert;
  const color = report.level === "ok" ? "text-success" : report.level === "caution" ? "text-warning" : "text-danger";
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Icon className={`size-4 ${color}`} aria-hidden /> Posting check
        </CardTitle>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      {report.signals.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Recent, detailed, with pay listed and a clear way to apply.</p>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {report.signals.map((s) => (
            <li key={s.code} className="flex gap-2"><span className="text-muted">•</span>{s.message}</li>
          ))}
        </ul>
      )}
      {report.ageDays === undefined && (
        <p className="mt-3 text-xs text-muted">Posting date unknown. Importing from a Greenhouse, Lever or Ashby link records it.</p>
      )}
    </Card>
  );
}
