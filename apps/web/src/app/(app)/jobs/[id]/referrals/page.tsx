import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { isWriterConfigured } from "@/lib/ai-writer";
import { loadJob } from "@/lib/writing";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { NotConfigured } from "@/components/writing/grounding-note";
import { AddContactForm, ContactCard, type ContactRow } from "./contacts";

export const metadata = { title: "Referrals" };

export default async function ReferralsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await requireUser();
  const [job, { data: contacts }] = await Promise.all([
    loadJob(supabase, id),
    supabase
      .from("contacts")
      .select("id, name, role, company, relationship, email, linkedin_url, notes, status, draft_channel, draft_subject, draft_message, last_contacted_at")
      .eq("job_id", id)
      .order("created_at")
      .overrideTypes<ContactRow[], { merge: false }>(),
  ]);
  if (!job) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Referrals"
        subtitle={`People who could refer you to ${job.title} at ${job.company}`}
        actions={<ButtonLink href={`/jobs/${id}`} variant="secondary">Back to job</ButtonLink>}
      />
      {!isWriterConfigured() && <NotConfigured />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <Card className="h-fit">
          <CardTitle className="mb-4">Add a contact</CardTitle>
          <AddContactForm jobId={id} defaultCompany={job.company} />
        </Card>
        <div className="space-y-4">
          {contacts && contacts.length > 0 ? (
            contacts.map((c) => <ContactCard key={c.id} contact={c} />)
          ) : (
            <EmptyState
              icon={<Users className="size-6" aria-hidden />}
              title="No contacts yet"
              body="Add someone at the company, such as a former colleague, an alum or a recruiter. Claude drafts a referral request you can edit and send yourself."
            />
          )}
        </div>
      </div>
    </div>
  );
}
