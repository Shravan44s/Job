import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import type { ResumeContent } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";
import { ResumeView } from "@/components/resume-view";
import { PrintButton } from "@/components/print-button";

type Row = { content: ResumeContent; jobs: { company: string; title: string } | null };

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("resumes")
    .select("content, jobs(company, title)")
    .eq("job_id", id)
    .maybeSingle<Row>();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const data = await load((await params).id);
  // Becomes the default PDF filename when saving.
  return { title: { absolute: data ? `${data.content.fullName} - ${data.jobs?.company ?? "Resume"}` : "Resume" }, robots: "noindex" };
}

export default async function PrintResume({ params }: { params: Promise<{ id: string }> }) {
  const data = await load((await params).id);
  if (!data) notFound();
  return (
    <div className="min-h-dvh bg-neutral-100 py-8 print:bg-white print:py-0" data-print>
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-4 print:hidden">
        <p className="text-sm text-neutral-600">Tip: in the print dialog, choose “Save as PDF” and turn off headers/footers.</p>
        <PrintButton />
      </div>
      <div className="mx-auto max-w-[210mm] bg-white p-[14mm] text-neutral-900 shadow print:max-w-none print:p-0 print:shadow-none">
        <ResumeView r={data.content} />
      </div>
    </div>
  );
}
