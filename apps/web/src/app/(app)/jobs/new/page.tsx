import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/pipeline";
import { Card, PageHeader } from "@/components/ui/card";
import { AddJobForm } from "./add-job-form";

export const metadata = { title: "Add job" };

export default async function NewJobPage() {
  const { supabase } = await requireUser();
  const profile = await getProfile(supabase);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Add a job" subtitle="We'll parse the requirements, tailor your resume and score it." />
      {!profile && (
        <p className="mb-4 rounded-xl bg-warning/15 p-3 text-sm text-warning">
          Your profile is empty, so we can save the job but not tailor a resume yet.{" "}
          <Link href="/profile" className="font-medium underline">Complete your profile</Link> first for the best results.
        </p>
      )}
      <Card className="p-6"><AddJobForm defaultCurrency={profile?.preferences.currency} /></Card>
    </div>
  );
}
