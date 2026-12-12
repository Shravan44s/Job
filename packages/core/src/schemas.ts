import { z } from "zod";

/** ISO-ish "YYYY-MM" or "YYYY" date, or null for "present". */
const yearMonth = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, "Use YYYY or YYYY-MM");

/** http(s) only — blocks javascript:, data: and other schemes in rendered links. */
const httpUrl = z.url({ protocol: /^https?$/, hostname: z.regexes.domain });

const shortText = z.string().trim().min(1).max(200);
const bullet = z.string().trim().min(1).max(500);

export const LinkSchema = z.object({
  label: z.string().trim().min(1).max(50),
  url: httpUrl.max(500),
});

export const ExperienceSchema = z.object({
  id: z.string().min(1).max(64),
  company: shortText,
  title: shortText,
  location: z.string().trim().max(120).optional(),
  start: yearMonth,
  end: yearMonth.nullable(), // null = current role
  bullets: z.array(bullet).max(20),
  skills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
});

export const ProjectSchema = z.object({
  id: z.string().min(1).max(64),
  name: shortText,
  url: httpUrl.max(500).optional(),
  bullets: z.array(bullet).max(10),
  skills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
});

export const EducationSchema = z.object({
  id: z.string().min(1).max(64),
  institution: shortText,
  degree: shortText,
  field: z.string().trim().max(120).optional(),
  start: yearMonth.optional(),
  end: yearMonth.nullable().optional(),
  grade: z.string().trim().max(40).optional(),
});

export const CertificationSchema = z.object({
  id: z.string().min(1).max(64),
  name: shortText,
  issuer: z.string().trim().max(120).optional(),
  date: yearMonth.optional(),
});

export const JobPreferencesSchema = z.object({
  roles: z.array(shortText).max(20).default([]),
  locations: z.array(shortText).max(20).default([]),
  remote: z.enum(["onsite", "hybrid", "remote", "any"]).default("any"),
  minSalary: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).default("INR"),
  noticePeriodDays: z.number().int().min(0).max(365).optional(),
});

/** The user's master career record. Every tailored resume must be derivable from this. */
export const ProfileSchema = z.object({
  fullName: shortText,
  headline: z.string().trim().max(200).optional(),
  email: z.email().max(254),
  phone: z.string().trim().max(30).optional(),
  location: z.string().trim().max(120).optional(),
  summary: z.string().trim().max(2000).optional(),
  links: z.array(LinkSchema).max(10).default([]),
  experience: z.array(ExperienceSchema).max(30).default([]),
  projects: z.array(ProjectSchema).max(30).default([]),
  education: z.array(EducationSchema).max(10).default([]),
  certifications: z.array(CertificationSchema).max(30).default([]),
  skills: z.array(z.string().trim().min(1).max(60)).max(150).default([]),
  preferences: JobPreferencesSchema.prefault({}),
});

/** A rendered resume: a selection/rewrite of profile content for a target job. */
export const ResumeContentSchema = z.object({
  fullName: shortText,
  headline: z.string().trim().max(200).optional(),
  contact: z.object({
    email: z.email(),
    phone: z.string().optional(),
    location: z.string().optional(),
    links: z.array(LinkSchema).default([]),
  }),
  summary: z.string().trim().max(1200).optional(),
  skills: z.array(z.string()).max(60),
  experience: z.array(ExperienceSchema.omit({ skills: true })),
  projects: z.array(ProjectSchema.omit({ skills: true })).default([]),
  education: z.array(EducationSchema).default([]),
  certifications: z.array(CertificationSchema).default([]),
});

export const JobSourceSchema = z.enum([
  "manual",
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "workday",
  "linkedin",
  "naukri",
  "email",
  "other",
]);

export const ApplyMethodSchema = z.enum(["email", "extension", "external"]);

export const JobSchema = z.object({
  source: JobSourceSchema,
  externalId: z.string().max(200).optional(),
  company: shortText,
  title: shortText,
  location: z.string().trim().max(200).optional(),
  description: z.string().trim().min(30).max(50_000),
  applyUrl: httpUrl.max(2000).optional(),
  applyEmail: z.email().optional(),
  applyMethod: ApplyMethodSchema.default("external"),
  /** When the employer published the posting (from an imported ATS link). */
  postedAt: z.iso.datetime({ offset: true }).optional(),
  salaryMin: z.number().int().nonnegative().max(1e12).optional(),
  salaryMax: z.number().int().nonnegative().max(1e12).optional(),
  salaryCurrency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code").optional(),
  salaryPeriod: z.enum(["year", "month", "hour"]).optional(),
}).refine((j) => j.salaryMin === undefined || j.salaryMax === undefined || j.salaryMin <= j.salaryMax, {
  message: "Minimum must not exceed maximum",
  path: ["salaryMax"],
});

/** Structured requirements extracted from a JD (by AI or the heuristic parser). */
export const ParsedJDSchema = z.object({
  mustHave: z.array(z.string()).max(60),
  niceToHave: z.array(z.string()).max(60),
  keywords: z.array(z.string()).max(120),
  seniority: z.enum(["intern", "junior", "mid", "senior", "lead", "unknown"]).default("unknown"),
  minYears: z.number().min(0).max(40).optional(),
});

export const APPLICATION_STATUSES = [
  "discovered",
  "tailored",
  "queued",
  "approved",
  "submitting",
  "applied",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const;
export const ApplicationStatusSchema = z.enum(APPLICATION_STATUSES);

export type Link = z.infer<typeof LinkSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type Education = z.infer<typeof EducationSchema>;
export type Profile = z.infer<typeof ProfileSchema>;
export type ProfileInput = z.input<typeof ProfileSchema>;
export type ResumeContent = z.infer<typeof ResumeContentSchema>;
export type Job = z.infer<typeof JobSchema>;
export type JobInput = z.input<typeof JobSchema>;
export type JobSource = z.infer<typeof JobSourceSchema>;
export type ApplyMethod = z.infer<typeof ApplyMethodSchema>;
export type ParsedJD = z.infer<typeof ParsedJDSchema>;
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;
