/**
 * Import a job posting from a public ATS job-board link (Greenhouse, Lever, Ashby).
 *
 * Only these boards' official public JSON APIs are ever fetched, and the API URL is built from a
 * validated board slug + posting id, never from the user's URL itself, so this can't be used to
 * make the server request arbitrary hosts.
 */

export type ImportableAts = "greenhouse" | "lever" | "ashby";

export interface PostingRef {
  ats: ImportableAts;
  board: string;
  id: string;
  /** Lever runs a separate EU instance. */
  region?: "eu";
}

export interface ImportedJob {
  source: ImportableAts;
  externalId: string;
  company: string;
  title: string;
  location?: string;
  description: string;
  applyUrl?: string;
  postedAt?: string;
  salary?: { min?: number; max?: number; currency?: string; period?: "year" | "month" | "hour" };
}

const SLUG = /^[A-Za-z0-9_.-]{1,100}$/;
const NUMERIC_ID = /^\d{1,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Recognize a Greenhouse, Lever or Ashby posting link. Returns null for anything else. */
export function parsePostingUrl(raw: string): PostingRef | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

  // boards.greenhouse.io/{board}/jobs/{id}, job-boards.greenhouse.io/{board}/jobs/{id}
  // (also the .eu variants), or an embed link ?for={board}&token={id}
  if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(host)) {
    const embedBoard = url.searchParams.get("for");
    const embedId = url.searchParams.get("token") ?? url.searchParams.get("gh_jid");
    if (embedBoard && embedId && SLUG.test(embedBoard) && NUMERIC_ID.test(embedId)) {
      return { ats: "greenhouse", board: embedBoard, id: embedId };
    }
    const [board, jobs, id] = parts;
    if (board && jobs === "jobs" && id && SLUG.test(board) && NUMERIC_ID.test(id)) {
      return { ats: "greenhouse", board, id };
    }
    return null;
  }

  // jobs.lever.co/{company}/{uuid}[/apply], jobs.eu.lever.co/...
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    const [board, id] = parts;
    if (board && id && SLUG.test(board) && UUID.test(id)) {
      return { ats: "lever", board, id: id.toLowerCase(), ...(host.includes(".eu.") ? { region: "eu" as const } : {}) };
    }
    return null;
  }

  // jobs.ashbyhq.com/{org}/{uuid}[/application]
  if (host === "jobs.ashbyhq.com") {
    const [board, id] = parts;
    if (board && id && SLUG.test(board) && UUID.test(id)) {
      return { ats: "ashby", board, id: id.toLowerCase() };
    }
    return null;
  }

  return null;
}

/** The public API endpoint that returns this posting (Ashby returns the whole board). */
export function postingApiUrl(ref: PostingRef): string {
  const board = encodeURIComponent(ref.board);
  const id = encodeURIComponent(ref.id);
  switch (ref.ats) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}?pay_transparency=true`;
    case "lever":
      return `https://api${ref.region === "eu" ? ".eu" : ""}.lever.co/v0/postings/${board}/${id}`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${board}?includeCompensation=true`;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    const lower = e.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower]!;
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return m;
  });
}

/** Turn a posting's HTML into readable plain text, keeping list items and paragraphs. */
export function htmlToText(html: string): string {
  // Greenhouse double-encodes: the HTML itself arrives entity-escaped.
  const src = /&lt;\/?[a-z]/i.test(html) ? decodeEntities(html) : html;
  return decodeEntities(
    src
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<li[^>]*>/gi, "\n• ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|ul|ol|section)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Json = Record<string, unknown>;
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const obj = (v: unknown): Json | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const iso = (v: unknown): string | undefined => {
  const d = typeof v === "number" ? new Date(v) : typeof v === "string" ? new Date(v) : undefined;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
};

function period(v: unknown): "year" | "month" | "hour" | undefined {
  const s = String(v ?? "").toLowerCase();
  if (/year|annual/.test(s)) return "year";
  if (/month/.test(s)) return "month";
  if (/hour/.test(s)) return "hour";
  return undefined;
}

function titleCase(slug: string): string {
  return slug.replace(/[-_.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function greenhouse(ref: PostingRef, data: Json): ImportedJob {
  const pay = arr(data.pay_input_ranges).map(obj).find(Boolean);
  const cents = (v: unknown) => (num(v) === undefined ? undefined : Math.round(num(v)! / 100));
  return {
    source: "greenhouse",
    externalId: String(data.id ?? ref.id),
    company: str(data.company_name) ?? titleCase(ref.board),
    title: str(data.title) ?? "",
    location: str(obj(data.location)?.name),
    description: htmlToText(str(data.content) ?? ""),
    applyUrl: str(data.absolute_url),
    postedAt: iso(data.first_published) ?? iso(data.updated_at),
    salary: pay
      ? { min: cents(pay.min_cents), max: cents(pay.max_cents), currency: str(pay.currency_type)?.toUpperCase(), period: "year" }
      : undefined,
  };
}

function lever(ref: PostingRef, data: Json): ImportedJob {
  const lists = arr(data.lists)
    .map(obj)
    .filter((l): l is Json => Boolean(l))
    .map((l) => `${str(l.text) ?? ""}\n${htmlToText(str(l.content) ?? "").replace(/^(?!•)(?=\S)/gm, "• ")}`.trim());
  const description = [
    str(data.descriptionPlain) ?? htmlToText(str(data.description) ?? ""),
    ...lists,
    str(data.additionalPlain) ?? htmlToText(str(data.additional) ?? ""),
  ]
    .filter(Boolean)
    .join("\n\n");
  const range = obj(data.salaryRange);
  const categories = obj(data.categories);
  return {
    source: "lever",
    externalId: str(data.id) ?? ref.id,
    company: titleCase(ref.board),
    title: str(data.text) ?? "",
    location: str(categories?.location) ?? str(arr(categories?.allLocations)[0]),
    description,
    applyUrl: str(data.hostedUrl) ?? str(data.applyUrl),
    postedAt: iso(data.createdAt),
    salary: range
      ? { min: num(range.min), max: num(range.max), currency: str(range.currency)?.toUpperCase(), period: period(range.interval) }
      : undefined,
  };
}

function ashby(ref: PostingRef, data: Json): ImportedJob | null {
  const job = arr(data.jobs)
    .map(obj)
    .find((j) => j && String(j.id).toLowerCase() === ref.id);
  if (!job) return null;
  const comp = obj(job.compensation);
  const salary = arr(comp?.summaryComponents)
    .map(obj)
    .find((c) => c && /salary/i.test(String(c.compensationType ?? "")));
  const secondary = arr(job.secondaryLocations).map((l) => str(obj(l)?.location)).filter(Boolean);
  const location = [str(job.location), ...secondary].filter(Boolean).join(" / ") || undefined;
  return {
    source: "ashby",
    externalId: ref.id,
    company: titleCase(ref.board),
    title: str(job.title) ?? "",
    location: job.isRemote === true && location && !/remote/i.test(location) ? `${location} (Remote)` : location,
    description: str(job.descriptionPlain) ?? htmlToText(str(job.descriptionHtml) ?? ""),
    applyUrl: str(job.jobUrl) ?? str(job.applyUrl),
    postedAt: iso(job.publishedAt),
    salary: salary
      ? { min: num(salary.minValue), max: num(salary.maxValue), currency: str(salary.currencyCode)?.toUpperCase(), period: period(salary.interval) }
      : undefined,
  };
}

/** Normalize a board API response into a job. Returns null when the posting isn't in it. */
export function normalizePosting(ref: PostingRef, data: unknown): ImportedJob | null {
  const json = obj(data);
  if (!json) return null;
  const job = ref.ats === "greenhouse" ? greenhouse(ref, json) : ref.ats === "lever" ? lever(ref, json) : ashby(ref, json);
  if (!job || !job.title || !job.description) return null;
  if (job.salary && job.salary.min === undefined && job.salary.max === undefined) delete job.salary;
  return job;
}
