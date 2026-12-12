"use client";
import { useActionState, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import type { ProfileInput } from "@jobpilot/core";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { saveProfile, type SaveProfileState } from "./actions";
import { ResumeImport } from "./resume-import";

/* ---------- local editable shapes (strings everywhere, converted on save) ---------- */
type Exp = { id: string; company: string; title: string; location: string; start: string; end: string; current: boolean; bullets: string; skills: string };
type Proj = { id: string; name: string; url: string; bullets: string; skills: string };
type Edu = { id: string; institution: string; degree: string; field: string; start: string; end: string; grade: string };
type Cert = { id: string; name: string; issuer: string; date: string };
type LinkRow = { label: string; url: string };
type State = {
  fullName: string; headline: string; email: string; phone: string; location: string; summary: string;
  skills: string; links: LinkRow[]; experience: Exp[]; projects: Proj[]; education: Edu[]; certifications: Cert[];
  roles: string; locations: string; remote: "any" | "onsite" | "hybrid" | "remote";
};

const newId = () => crypto.randomUUID().slice(0, 8);
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const lines = (s: string) => s.split("\n").map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
const opt = (s: string) => (s.trim() === "" ? undefined : s.trim());

function fromProfile(p: ProfileInput): State {
  return {
    fullName: p.fullName ?? "", headline: p.headline ?? "", email: p.email ?? "", phone: p.phone ?? "",
    location: p.location ?? "", summary: p.summary ?? "", skills: (p.skills ?? []).join(", "),
    links: (p.links ?? []).map((l) => ({ label: l.label, url: l.url })),
    experience: (p.experience ?? []).map((e) => ({
      id: e.id, company: e.company, title: e.title, location: e.location ?? "", start: e.start, end: e.end ?? "",
      current: e.end === null, bullets: e.bullets.join("\n"), skills: (e.skills ?? []).join(", "),
    })),
    projects: (p.projects ?? []).map((pr) => ({ id: pr.id, name: pr.name, url: pr.url ?? "", bullets: pr.bullets.join("\n"), skills: (pr.skills ?? []).join(", ") })),
    education: (p.education ?? []).map((e) => ({ id: e.id, institution: e.institution, degree: e.degree, field: e.field ?? "", start: e.start ?? "", end: e.end ?? "", grade: e.grade ?? "" })),
    certifications: (p.certifications ?? []).map((c) => ({ id: c.id, name: c.name, issuer: c.issuer ?? "", date: c.date ?? "" })),
    roles: (p.preferences?.roles ?? []).join(", "), locations: (p.preferences?.locations ?? []).join(", "),
    remote: p.preferences?.remote ?? "any",
  };
}

function toProfile(s: State): ProfileInput {
  return {
    fullName: s.fullName.trim(), headline: opt(s.headline), email: s.email.trim(), phone: opt(s.phone),
    location: opt(s.location), summary: opt(s.summary), skills: csv(s.skills),
    links: s.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim() || "Website", url: l.url.trim() })),
    experience: s.experience.map((e) => ({
      id: e.id, company: e.company.trim(), title: e.title.trim(), location: opt(e.location), start: e.start,
      end: e.current ? null : e.end || null, bullets: lines(e.bullets), skills: csv(e.skills),
    })),
    projects: s.projects.map((p) => ({ id: p.id, name: p.name.trim(), url: opt(p.url), bullets: lines(p.bullets), skills: csv(p.skills) })),
    education: s.education.map((e) => ({ id: e.id, institution: e.institution.trim(), degree: e.degree.trim(), field: opt(e.field), start: opt(e.start), end: opt(e.end) ?? null, grade: opt(e.grade) })),
    certifications: s.certifications.map((c) => ({ id: c.id, name: c.name.trim(), issuer: opt(c.issuer), date: opt(c.date) })),
    preferences: { roles: csv(s.roles), locations: csv(s.locations), remote: s.remote },
  };
}

/* ---------- small helpers ---------- */
function Section({ title, onAdd, addLabel, children }: { title: string; onAdd?: () => void; addLabel?: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between">
        <CardTitle>{title}</CardTitle>
        {onAdd && (
          <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
            <Plus className="size-4" aria-hidden /> {addLabel}
          </Button>
        )}
      </div>
      {children}
    </Card>
  );
}

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger" aria-label={label}>
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

export function ProfileEditor({ initial, aiEnabled = false }: { initial: ProfileInput; aiEnabled?: boolean }) {
  const [s, setS] = useState<State>(() => fromProfile(initial));
  const [result, action, pending] = useActionState<SaveProfileState, FormData>(saveProfile, {});
  // The save result that was current when the user last edited. Dirty until a newer, successful save.
  const [editedAt, setEditedAt] = useState<SaveProfileState | null>(null);
  const dirty = editedAt !== null && (editedAt === result || !result.ok);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof State>(k: K, v: State[K]) => {
    setS((p) => ({ ...p, [k]: v }));
    setEditedAt(result);
  };
  const updateAt = <K extends "experience" | "projects" | "education" | "certifications" | "links">(
    k: K, i: number, patch: Partial<State[K][number]>,
  ) => set(k, s[k].map((row, j) => (j === i ? { ...row, ...patch } : row)) as State[K]);
  const removeAt = <K extends "experience" | "projects" | "education" | "certifications" | "links">(k: K, i: number) =>
    set(k, s[k].filter((_, j) => j !== i) as State[K]);

  return (
    <form action={action} className="space-y-6 pb-24">
      <input type="hidden" name="profile" value={JSON.stringify(toProfile(s))} />

      {aiEnabled && (
        <ResumeImport
          current={() => toProfile(s)}
          onImport={(p) => {
            setS(fromProfile(p));
            setEditedAt(result);
          }}
        />
      )}

      <Section title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><Input value={s.fullName} onChange={(e) => set("fullName", e.target.value)} required maxLength={200} autoComplete="name" /></Field>
          <Field label="Headline" hint="e.g. Full-stack engineer · React & Node.js"><Input value={s.headline} onChange={(e) => set("headline", e.target.value)} maxLength={200} /></Field>
          <Field label="Email"><Input type="email" value={s.email} onChange={(e) => set("email", e.target.value)} required autoComplete="email" /></Field>
          <Field label="Phone"><Input type="tel" value={s.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} autoComplete="tel" /></Field>
          <Field label="Location" className="sm:col-span-2"><Input value={s.location} onChange={(e) => set("location", e.target.value)} maxLength={120} placeholder="Pune, India" /></Field>
        </div>
        <Field label="Professional summary" hint="2–4 sentences. Tailoring keeps your words; it only reorders content.">
          <Textarea value={s.summary} onChange={(e) => set("summary", e.target.value)} maxLength={2000} rows={4} />
        </Field>
        <Field label="Skills" hint="Comma-separated. List everything you can genuinely back up in an interview.">
          <Textarea value={s.skills} onChange={(e) => set("skills", e.target.value)} rows={3} placeholder="TypeScript, React, Node.js, PostgreSQL, AWS" />
        </Field>
      </Section>

      <Section title="Experience" addLabel="Add role" onAdd={() => set("experience", [...s.experience, { id: newId(), company: "", title: "", location: "", start: "", end: "", current: false, bullets: "", skills: "" }])}>
        {s.experience.length === 0 && <p className="text-sm text-muted">Add your roles, most recent first.</p>}
        {s.experience.map((e, i) => (
          <div key={e.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex items-start gap-2">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Field label="Title"><Input value={e.title} onChange={(ev) => updateAt("experience", i, { title: ev.target.value })} required /></Field>
                <Field label="Company"><Input value={e.company} onChange={(ev) => updateAt("experience", i, { company: ev.target.value })} required /></Field>
                <Field label="Start"><Input type="month" value={e.start} onChange={(ev) => updateAt("experience", i, { start: ev.target.value })} required /></Field>
                <Field label="End">
                  <div className="flex items-center gap-3">
                    <Input type="month" value={e.end} disabled={e.current} onChange={(ev) => updateAt("experience", i, { end: ev.target.value })} />
                    <label className="flex shrink-0 items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={e.current} onChange={(ev) => updateAt("experience", i, { current: ev.target.checked })} className="accent-[var(--brand)]" /> Current
                    </label>
                  </div>
                </Field>
              </div>
              <RemoveButton onClick={() => removeAt("experience", i)} label={`Remove ${e.title || "role"}`} />
            </div>
            <Field label="Achievements" hint="One per line. Start with a verb and include numbers (%, ₹, users, time saved).">
              <Textarea value={e.bullets} onChange={(ev) => updateAt("experience", i, { bullets: ev.target.value })} rows={5} />
            </Field>
            <Field label="Skills used in this role" hint="Comma-separated">
              <Input value={e.skills} onChange={(ev) => updateAt("experience", i, { skills: ev.target.value })} />
            </Field>
          </div>
        ))}
      </Section>

      <Section title="Projects" addLabel="Add project" onAdd={() => set("projects", [...s.projects, { id: newId(), name: "", url: "", bullets: "", skills: "" }])}>
        {s.projects.map((p, i) => (
          <div key={p.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex items-start gap-2">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Field label="Name"><Input value={p.name} onChange={(ev) => updateAt("projects", i, { name: ev.target.value })} required /></Field>
                <Field label="Link"><Input type="url" value={p.url} onChange={(ev) => updateAt("projects", i, { url: ev.target.value })} placeholder="https://" /></Field>
              </div>
              <RemoveButton onClick={() => removeAt("projects", i)} label={`Remove ${p.name || "project"}`} />
            </div>
            <Field label="Highlights" hint="One per line"><Textarea value={p.bullets} onChange={(ev) => updateAt("projects", i, { bullets: ev.target.value })} rows={3} /></Field>
            <Field label="Skills" hint="Comma-separated"><Input value={p.skills} onChange={(ev) => updateAt("projects", i, { skills: ev.target.value })} /></Field>
          </div>
        ))}
      </Section>

      <Section title="Education" addLabel="Add education" onAdd={() => set("education", [...s.education, { id: newId(), institution: "", degree: "", field: "", start: "", end: "", grade: "" }])}>
        {s.education.map((e, i) => (
          <div key={e.id} className="flex items-start gap-2 rounded-xl border border-border p-4">
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field label="Institution"><Input value={e.institution} onChange={(ev) => updateAt("education", i, { institution: ev.target.value })} required /></Field>
              <Field label="Degree"><Input value={e.degree} onChange={(ev) => updateAt("education", i, { degree: ev.target.value })} required placeholder="B.Tech" /></Field>
              <Field label="Field of study"><Input value={e.field} onChange={(ev) => updateAt("education", i, { field: ev.target.value })} placeholder="Computer Science" /></Field>
              <Field label="Grade"><Input value={e.grade} onChange={(ev) => updateAt("education", i, { grade: ev.target.value })} placeholder="8.6 CGPA" /></Field>
              <Field label="Start"><Input type="month" value={e.start} onChange={(ev) => updateAt("education", i, { start: ev.target.value })} /></Field>
              <Field label="End"><Input type="month" value={e.end} onChange={(ev) => updateAt("education", i, { end: ev.target.value })} /></Field>
            </div>
            <RemoveButton onClick={() => removeAt("education", i)} label={`Remove ${e.institution || "education"}`} />
          </div>
        ))}
      </Section>

      <Section title="Certifications" addLabel="Add" onAdd={() => set("certifications", [...s.certifications, { id: newId(), name: "", issuer: "", date: "" }])}>
        {s.certifications.map((c, i) => (
          <div key={c.id} className="flex items-start gap-2">
            <div className="grid flex-1 gap-3 sm:grid-cols-3">
              <Field label="Name"><Input value={c.name} onChange={(ev) => updateAt("certifications", i, { name: ev.target.value })} required /></Field>
              <Field label="Issuer"><Input value={c.issuer} onChange={(ev) => updateAt("certifications", i, { issuer: ev.target.value })} /></Field>
              <Field label="Date"><Input type="month" value={c.date} onChange={(ev) => updateAt("certifications", i, { date: ev.target.value })} /></Field>
            </div>
            <RemoveButton onClick={() => removeAt("certifications", i)} label="Remove certification" />
          </div>
        ))}
      </Section>

      <Section title="Links" addLabel="Add link" onAdd={() => set("links", [...s.links, { label: "", url: "" }])}>
        {s.links.map((l, i) => (
          <div key={i} className="flex items-end gap-2">
            <Field label="Label" className="w-36"><Input value={l.label} onChange={(ev) => updateAt("links", i, { label: ev.target.value })} placeholder="LinkedIn" /></Field>
            <Field label="URL" className="flex-1"><Input type="url" value={l.url} onChange={(ev) => updateAt("links", i, { url: ev.target.value })} placeholder="https://" /></Field>
            <RemoveButton onClick={() => removeAt("links", i)} label="Remove link" />
          </div>
        ))}
      </Section>

      <Section title="Job preferences">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Target roles" hint="Comma-separated"><Input value={s.roles} onChange={(e) => set("roles", e.target.value)} placeholder="Frontend Engineer, Full-stack" /></Field>
          <Field label="Preferred locations" hint="Comma-separated"><Input value={s.locations} onChange={(e) => set("locations", e.target.value)} placeholder="Pune, Bengaluru" /></Field>
          <Field label="Work mode">
            <Select value={s.remote} onChange={(e) => set("remote", e.target.value as State["remote"])}>
              <option value="any">Any</option><option value="remote">Remote</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option>
            </Select>
          </Field>
        </div>
      </Section>

      <div className="glass sticky bottom-20 z-20 flex items-center justify-between gap-3 rounded-2xl p-3 md:bottom-4">
        <div className="min-w-0 text-sm" aria-live="polite">
          {result.error && <span className="text-danger">{result.error}</span>}
          {result.errors && (
            <span className="text-danger">
              Fix {result.errors.length} field{result.errors.length === 1 ? "" : "s"}: {result.errors.slice(0, 2).map((e) => `${e.path || "profile"} — ${e.message}`).join("; ")}
            </span>
          )}
          {result.ok && !dirty && <span className="flex items-center gap-1.5 text-success"><CheckCircle2 className="size-4" aria-hidden /> Saved</span>}
          {dirty && !pending && <span className="text-muted">Unsaved changes</span>}
        </div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save profile
        </Button>
      </div>
    </form>
  );
}
