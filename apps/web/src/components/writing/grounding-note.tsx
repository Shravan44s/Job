import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { GroundingResult } from "@jobpilot/writer";
import { cn } from "@/lib/utils";

/** Result of the honesty check: every number and skill must come from the profile. */
export function GroundingNote({ grounding, className }: { grounding: GroundingResult | null | undefined; className?: string }) {
  if (!grounding) return null;
  return (
    <div className={cn("flex items-start gap-2 text-sm", className)} role="status">
      {grounding.ok ? (
        <>
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <p><strong>Fact-checked.</strong> Every number and skill comes from your profile.</p>
        </>
      ) : (
        <>
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div>
            <p><strong>Check before sending.</strong> These claims aren&apos;t in your profile:</p>
            <ul className="mt-1 list-disc pl-4 text-muted">
              {grounding.issues.slice(0, 6).map((i) => <li key={i.kind + i.value}>{i.message}</li>)}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

export function NotConfigured() {
  return (
    <p className="rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning">
      AI writing needs a Claude API key. Add <code>ANTHROPIC_API_KEY</code> to the server environment.
    </p>
  );
}
