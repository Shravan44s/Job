"use client";
import { useActionState, useState, useTransition } from "react";
import { Download, Loader2, Sparkles } from "lucide-react";
import type { ImportedJob } from "@jobpilot/core";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { addJob, importJobFromLink, type AddJobState } from "../actions";

export function AddJobForm({ defaultCurrency = "INR" }: { defaultCurrency?: string }) {
  const [state, action, pending] = useActionState<AddJobState, FormData>(addJob, {});
  const err = state.fieldErrors ?? {};

  const [link, setLink] = useState("");
  const [imported, setImported] = useState<ImportedJob | null>(null);
  const [importError, setImportError] = useState<string>();
  const [importing, startImport] = useTransition();
  // Bumped after each import so the uncontrolled fields remount with the new defaults.
  const [version, setVersion] = useState(0);

  const runImport = () =>
    startImport(async () => {
      setImportError(undefined);
      const res = await importJobFromLink(link);
      if (res.job) {
        setImported(res.job);
        setVersion((v) => v + 1);
      } else {
        setImportError(res.error);
      }
    });

  const j = imported;
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-fg/3 p-4">
        <p className="mb-2 text-sm font-medium">Import from a job link</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (link) runImport();
              }
            }}
            maxLength={2000}
            placeholder="https://boards.greenhouse.io/acme/jobs/123…"
            aria-label="Job link to import"
          />
          <Button type="button" variant="secondary" onClick={runImport} disabled={!link || importing} className="shrink-0">
            {importing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
            Import
          </Button>
        </div>
        <p className={importError ? "mt-2 text-xs text-danger" : "mt-2 text-xs text-muted"} role={importError ? "alert" : undefined}>
          {importError ??
            (j
              ? `Imported "${j.title}" from ${j.company}. Check the details below, then save.`
              : "Works with Greenhouse, Lever and Ashby links. For other sites, fill the form by hand.")}
        </p>
      </div>

      <form action={action} className="space-y-4" key={version}>
        {j && <input type="hidden" name="externalId" value={j.externalId} />}
        {j?.postedAt && <input type="hidden" name="postedAt" value={j.postedAt} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title" error={err.title}>
            <Input name="title" required maxLength={200} placeholder="Senior Frontend Engineer" defaultValue={j?.title} />
          </Field>
          <Field label="Company" error={err.company}>
            <Input name="company" required maxLength={200} placeholder="Acme" defaultValue={j?.company} />
          </Field>
          <Field label="Location" error={err.location}>
            <Input name="location" maxLength={200} placeholder="Bengaluru / Remote" defaultValue={j?.location} />
          </Field>
          <Field label="Job link" hint="LinkedIn, Naukri, Greenhouse, Lever, company site…" error={err.applyUrl}>
            <Input name="applyUrl" type="url" inputMode="url" maxLength={2000} placeholder="https://…" defaultValue={j?.applyUrl ?? (j ? link : undefined)} />
          </Field>
          <Field label="Apply by email (optional)" hint="If the posting asks you to email HR" error={err.applyEmail} className="sm:col-span-2">
            <Input name="applyEmail" type="email" maxLength={254} placeholder="careers@acme.com" />
          </Field>
        </div>

        <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <legend className="mb-2 text-xs font-medium text-muted">Advertised pay (optional)</legend>
          <Field label="Minimum" error={err.salaryMin}>
            <Input name="salaryMin" inputMode="numeric" placeholder="18,00,000" defaultValue={j?.salary?.min} />
          </Field>
          <Field label="Maximum" error={err.salaryMax}>
            <Input name="salaryMax" inputMode="numeric" placeholder="24,00,000" defaultValue={j?.salary?.max} />
          </Field>
          <Field label="Currency" error={err.salaryCurrency}>
            <Input name="salaryCurrency" maxLength={3} className="uppercase" defaultValue={j?.salary?.currency ?? defaultCurrency} />
          </Field>
          <Field label="Per">
            <Select name="salaryPeriod" defaultValue={j?.salary?.period ?? "year"}>
              <option value="year">Year</option>
              <option value="month">Month</option>
              <option value="hour">Hour</option>
            </Select>
          </Field>
        </fieldset>

        <Field label="Job description" hint="Paste the full description, including requirements." error={err.description}>
          <Textarea name="description" required minLength={30} maxLength={50000} rows={14} placeholder="About the role…" defaultValue={j?.description} />
        </Field>
        {state.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {pending ? "Tailoring…" : "Save & tailor resume"}
        </Button>
      </form>
    </div>
  );
}
