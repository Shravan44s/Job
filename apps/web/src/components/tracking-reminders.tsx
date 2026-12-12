import Link from "next/link";
import { BellRing, CalendarDays, Ghost, Mail, Target } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Card, CardTitle } from "@/components/ui/card";
import { formatDateTime, loadTrackedApplications } from "@/lib/tracking";
import { loadWeekProgress } from "@/lib/goals";

/** Dashboard card: follow-ups due, ghosted applications, interviews needing prep, and this week's goal. */
export async function TrackingReminders({ supabase }: { supabase: SupabaseClient }) {
  const now = new Date();
  const apps = await loadTrackedApplications(supabase, now);
  const week = await loadWeekProgress(supabase, apps, now);

  const followUps = apps.filter((a) => a.tracking.followUpDue);
  const ghosted = apps.filter((a) => a.tracking.ghosted);
  const horizon = now.getTime() + 48 * 3_600_000;
  const prep = apps
    .flatMap((a) => a.interviews.map((i) => ({ ...i, job: a.job })))
    .filter((i) => i.outcome === "pending" && !i.prepDone)
    .filter((i) => {
      const t = new Date(i.startsAt).getTime();
      return t > now.getTime() && t <= horizon;
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const items: { key: string; icon: typeof Mail; text: string; href: string; tone: string }[] = [
    ...prep.map((i) => ({
      key: `prep-${i.id}`,
      icon: CalendarDays,
      text: `Prep for ${i.job.company} interview · ${formatDateTime(i.startsAt)}`,
      href: "/interviews",
      tone: "text-brand",
    })),
    ...followUps.slice(0, 5).map((a) => ({
      key: `fu-${a.id}`,
      icon: Mail,
      text: `Follow up with ${a.job.company} (${a.job.title}) · ${a.tracking.daysQuiet}d since last contact`,
      href: "/applications",
      tone: "text-warning",
    })),
  ];
  if (followUps.length > 5)
    items.push({ key: "fu-more", icon: Mail, text: `${followUps.length - 5} more follow-ups due`, href: "/applications", tone: "text-warning" });
  if (ghosted.length > 0)
    items.push({
      key: "ghosted",
      icon: Ghost,
      text: `${ghosted.length} application${ghosted.length === 1 ? " has" : "s have"} gone quiet for 3+ weeks`,
      href: "/applications",
      tone: "text-muted",
    });

  const apply = week.items[0]!;
  if (apps.length === 0 && !week.hasGoal) return null;

  return (
    <Card>
      <CardTitle className="flex items-center gap-2"><BellRing className="size-4 text-brand" aria-hidden /> Reminders</CardTitle>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted">You&apos;re all caught up. Nothing to follow up on or prep for in the next two days.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {items.map(({ key, icon: Icon, text, href, tone }) => (
            <li key={key}>
              <Link href={href} className="flex items-start gap-3 rounded-xl p-2 text-sm transition hover:bg-fg/5">
                <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden />
                {text}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/insights" className="mt-3 flex items-center gap-3 rounded-xl border-t border-border p-2 pt-3 text-sm text-muted transition hover:text-fg">
        <Target className="size-4 shrink-0" aria-hidden />
        {week.hasGoal
          ? `This week: ${apply.done} of ${apply.target} applications sent`
          : "Set a weekly goal"}
      </Link>
    </Card>
  );
}
