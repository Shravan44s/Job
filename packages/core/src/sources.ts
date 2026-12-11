import type { ApplyMethod, JobSource } from "./schemas";

const HOSTS: [RegExp, JobSource][] = [
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)naukri\.com$/, "naukri"],
  [/(^|\.)greenhouse\.io$/, "greenhouse"],
  [/(^|\.)lever\.co$/, "lever"],
  [/(^|\.)ashbyhq\.com$/, "ashby"],
  [/(^|\.)smartrecruiters\.com$/, "smartrecruiters"],
  [/(^|\.)myworkdayjobs\.com$/, "workday"],
];

/** Identify the job board from an apply/posting URL. */
export function detectSource(url: string | undefined): JobSource {
  if (!url) return "manual";
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "manual";
  }
  return HOSTS.find(([re]) => re.test(host))?.[1] ?? "other";
}

/** Sources whose forms the browser extension can autofill (user still clicks Submit). */
export const EXTENSION_SOURCES: readonly JobSource[] = [
  "linkedin", "naukri", "greenhouse", "lever", "ashby", "smartrecruiters", "workday",
];

export function detectApplyMethod(opts: { applyUrl?: string; applyEmail?: string }): ApplyMethod {
  if (opts.applyEmail) return "email";
  return EXTENSION_SOURCES.includes(detectSource(opts.applyUrl)) ? "extension" : "external";
}
