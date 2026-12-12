import type { NextRequest } from "next/server";
import { z } from "zod";
import { buildIcs } from "@jobpilot/core";
import { createClient } from "@/lib/supabase/server";
import { INTERVIEW_KIND_LABEL } from "@/lib/tracking";

type Row = {
  id: string;
  round: string;
  kind: keyof typeof INTERVIEW_KIND_LABEL;
  starts_at: string;
  duration_minutes: number;
  location: string | null;
  notes: string | null;
  outcome: string;
  applications: { jobs: { id: string; company: string; title: string } | null } | null;
};

/** Download interviews as an .ics file: all upcoming ones, or one with ?id=. Includes day-before prep reminders. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new Response("Sign in first", { status: 401 });

  const id = request.nextUrl.searchParams.get("id");
  let q = supabase
    .from("interviews")
    .select("id, round, kind, starts_at, duration_minutes, location, notes, outcome, applications(jobs(id, company, title))")
    .order("starts_at");
  if (id) {
    if (!z.uuid().safeParse(id).success) return new Response("Bad id", { status: 400 });
    q = q.eq("id", id);
  } else {
    q = q.gte("starts_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  }
  const { data, error } = await q.overrideTypes<Row[], { merge: false }>();
  if (error) return new Response("Couldn't load interviews", { status: 500 });

  const origin = request.nextUrl.origin;
  const ics = buildIcs(
    (data ?? []).map((r) => {
      const job = r.applications?.jobs;
      return {
        id: r.id,
        title: job ? `${r.round} · ${job.company} (${job.title})` : r.round,
        startsAt: r.starts_at,
        durationMinutes: r.duration_minutes,
        location: r.location,
        description: [`${INTERVIEW_KIND_LABEL[r.kind]} interview`, r.notes].filter(Boolean).join("\n\n"),
        url: job ? `${origin}/jobs/${job.id}` : null,
        cancelled: r.outcome === "cancelled",
      };
    }),
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${id ? "interview" : "interviews"}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
