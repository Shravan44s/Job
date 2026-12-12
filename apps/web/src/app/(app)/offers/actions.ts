"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

export type OfferState = { error?: string; fieldErrors?: Record<string, string> };

const money = z.preprocess((v) => {
  const s = typeof v === "string" ? v.replace(/[,\s_]/g, "") : "";
  return s === "" ? 0 : Number(s);
}, z.number({ error: "Enter a number" }).nonnegative("Must be 0 or more").max(1e12).transform(Math.round));

const OfferForm = z.object({
  jobId: z.uuid({ error: "Pick a job" }),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter code like INR"),
  base: money.refine((n) => n > 0, "Enter the fixed/base salary"),
  variable: money,
  variablePayout: z.coerce.number().int().min(0).max(200),
  joiningBonus: money,
  equityAnnual: money,
  employerPf: money,
  gratuity: money,
  insurance: money,
  otherBenefits: money,
  deadline: z.union([z.literal(""), z.iso.date()]).transform((d) => d || null),
  notes: z.string().trim().max(2000).transform((n) => n || null),
});

export async function saveOffer(_prev: OfferState, form: FormData): Promise<OfferState> {
  const { supabase, user } = await requireUser();
  const parsed = OfferForm.safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { fieldErrors };
  }
  const o = parsed.data;
  const { error } = await supabase.from("offers").upsert(
    {
      user_id: user.id,
      job_id: o.jobId,
      currency: o.currency,
      base: o.base,
      variable: o.variable,
      variable_payout: o.variablePayout,
      joining_bonus: o.joiningBonus,
      equity_annual: o.equityAnnual,
      employer_pf: o.employerPf,
      gratuity: o.gratuity,
      insurance: o.insurance,
      other_benefits: o.otherBenefits,
      deadline: o.deadline,
      notes: o.notes,
    },
    { onConflict: "user_id,job_id" },
  );
  if (error) {
    console.error(error);
    return { error: "Couldn't save this offer. Please try again." };
  }
  revalidatePath("/offers");
  revalidatePath(`/jobs/${o.jobId}`);
  redirect("/offers");
}

export async function deleteOffer(offerId: string): Promise<void> {
  const id = z.uuid().parse(offerId);
  const { supabase } = await requireUser();
  await supabase.from("offers").delete().eq("id", id);
  revalidatePath("/offers");
}
