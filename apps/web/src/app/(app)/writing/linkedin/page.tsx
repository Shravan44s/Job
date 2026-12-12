import { IdCard } from "lucide-react";
import type { LinkedInRewrite } from "@jobpilot/writer";
import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { getProfile } from "@/lib/pipeline";
import { loadDraft } from "@/lib/writing";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { CopyButton } from "@/components/writing/copy-button";
import { GroundingNote, NotConfigured } from "@/components/writing/grounding-note";
import { LinkedInForm } from "./linkedin-form";

export const metadata = { title: "LinkedIn rewrite" };

export default async function LinkedInPage() {
  const { supabase } = await requireUser();
  const [profile, draft] = await Promise.all([
    getProfile(supabase),
    loadDraft<LinkedInRewrite & { roles: string[] }>(supabase, "linkedin", null),
  ]);
  const rewrite = draft?.content;
  const roles = rewrite?.roles?.length ? rewrite.roles : (profile?.preferences.roles ?? []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="LinkedIn rewrite"
        subtitle="A headline and About section aimed at the roles you want, using only what's in your profile."
        actions={<ButtonLink href="/writing" variant="secondary">All writing tools</ButtonLink>}
      />
      {!isWriterConfigured() && <NotConfigured />}
      <Card>
        <LinkedInForm defaultRoles={roles.join(", ")} hasDraft={Boolean(rewrite)} />
      </Card>

      {!rewrite ? (
        <EmptyState icon={<IdCard className="size-6" aria-hidden />} title="No rewrite yet" body="Enter the roles you're targeting and Claude will draft three headlines and an About section." />
      ) : (
        <>
          <GroundingNote grounding={draft.grounding} />
          <Card className="space-y-3">
            <CardTitle>Headline options</CardTitle>
            <ul className="space-y-3">
              {rewrite.headlines.map((h, i) => (
                <li key={i} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3 text-sm">
                  <span>{h}</span>
                  <CopyButton text={h} />
                </li>
              ))}
            </ul>
            {profile?.headline && <p className="text-xs text-muted">Current headline in your profile: {profile.headline}</p>}
          </Card>
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle>About</CardTitle>
              <CopyButton text={rewrite.about} />
            </div>
            <p className="whitespace-pre-wrap text-sm">{rewrite.about}</p>
            <p className="text-xs text-muted">{rewrite.about.length} / 2,600 characters</p>
          </Card>
        </>
      )}
    </div>
  );
}
