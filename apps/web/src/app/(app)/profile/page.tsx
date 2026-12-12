import type { ProfileInput } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/pipeline";
import { PageHeader } from "@/components/ui/card";
import { isAiConfigured } from "@/lib/ai/resume-parser";
import { ProfileEditor } from "./profile-editor";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { supabase, user } = await requireUser();
  const profile = await getProfile(supabase);
  const initial: ProfileInput = profile ?? {
    fullName: (user.user_metadata?.full_name as string | undefined) ?? "",
    email: user.email ?? "",
  };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Your profile"
        subtitle="Your master career record. Every tailored resume is built only from what's here, so be complete and accurate."
      />
      <ProfileEditor initial={initial} aiEnabled={isAiConfigured()} />
    </div>
  );
}
