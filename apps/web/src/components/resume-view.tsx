import type { ResumeContent } from "@jobpilot/core";

function range(start?: string, end?: string | null) {
  const fmt = (s: string) => {
    const [y, m] = s.split("-");
    return m ? new Date(Number(y), Number(m) - 1).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : y;
  };
  if (!start) return end ? fmt(end) : "";
  return `${fmt(start)} – ${end ? fmt(end) : "Present"}`;
}

/**
 * ATS-safe resume layout: single column, standard headings, real text (no tables/icons/columns),
 * so parsers read it in order. Used for on-screen preview and print-to-PDF.
 */
function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-1.5 mt-4 border-b border-current/20 pb-0.5 text-[0.8em] font-bold uppercase tracking-wider">{children}</h2>;
}

export function ResumeView({ r }: { r: ResumeContent }) {
  return (
    <article className="resume text-[13px] leading-snug">
      <header className="text-center">
        <h1 className="text-[1.8em] font-bold leading-tight">{r.fullName}</h1>
        {r.headline && <p className="mt-0.5">{r.headline}</p>}
        <p className="mt-1 text-[0.92em]">
          {[r.contact.email, r.contact.phone, r.contact.location, ...r.contact.links.map((l) => l.url)].filter(Boolean).join(" | ")}
        </p>
      </header>

      {r.summary && (<><H>Summary</H><p>{r.summary}</p></>)}

      {r.skills.length > 0 && (<><H>Skills</H><p>{r.skills.join(", ")}</p></>)}

      {r.experience.length > 0 && (
        <>
          <H>Experience</H>
          {r.experience.map((e) => (
            <section key={e.id} className="mb-2.5">
              <div className="flex flex-wrap justify-between gap-x-4">
                <p><strong>{e.title}</strong>, {e.company}{e.location ? `, ${e.location}` : ""}</p>
                <p>{range(e.start, e.end)}</p>
              </div>
              <ul className="ml-4 mt-0.5 list-disc">
                {e.bullets.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            </section>
          ))}
        </>
      )}

      {r.projects.length > 0 && (
        <>
          <H>Projects</H>
          {r.projects.map((p) => (
            <section key={p.id} className="mb-2">
              <p><strong>{p.name}</strong>{p.url ? ` — ${p.url}` : ""}</p>
              <ul className="ml-4 list-disc">{p.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
            </section>
          ))}
        </>
      )}

      {r.education.length > 0 && (
        <>
          <H>Education</H>
          {r.education.map((ed) => (
            <div key={ed.id} className="flex flex-wrap justify-between gap-x-4">
              <p><strong>{ed.degree}{ed.field ? `, ${ed.field}` : ""}</strong>, {ed.institution}{ed.grade ? ` — ${ed.grade}` : ""}</p>
              <p>{range(ed.start, ed.end)}</p>
            </div>
          ))}
        </>
      )}

      {r.certifications.length > 0 && (
        <>
          <H>Certifications</H>
          <ul className="ml-4 list-disc">
            {r.certifications.map((c) => <li key={c.id}>{c.name}{c.issuer ? `, ${c.issuer}` : ""}{c.date ? ` (${c.date})` : ""}</li>)}
          </ul>
        </>
      )}
    </article>
  );
}
