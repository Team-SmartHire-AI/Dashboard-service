import { z } from "zod";

const text = z.string().trim().min(1);
const timestamp = z.iso.datetime({ offset: true });
const numeric = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).nullish();

// Project only fields the browser needs. Do not pass credentials or resume references.
const job = z.object({
  id: z.uuid(),
  title: text,
  location: text.nullish(),
  work_mode: text,
  employment_type: text,
  salary_min: numeric,
  salary_max: numeric,
  status: text,
  created_at: timestamp
});

const application = z.object({
  id: z.uuid(),
  candidate_id: z.uuid(),
  job_id: z.uuid(),
  job_title: text.nullish(),
  status: text,
  applied_at: timestamp
});

const schedule = z.object({
  id: z.uuid(),
  interview_id: z.uuid(),
  interview_scheduled_at: timestamp.nullable(),
  status: text,
  candidate_response: text.nullish()
});

function rows<T extends { id: string }>(item: z.ZodType<T>) {
  return z.array(item).refine((list) => new Set(list.map((row) => row.id)).size === list.length);
}

// Each service authenticates the bearer token and returns the caller's own scope.
export const recruitment = z.object({
  candidate_id: z.uuid(),
  jobs: rows(job).nullable(),
  applications: rows(application).nullable()
});
export const interviews = z.object({
  candidate_id: z.uuid(),
  interviews: rows(schedule)
});

export const account = z.object({
  user: z.object({ id: z.uuid(), name: text, role: text, status: text })
});
export const snapshot = z.object({
  jobs: rows(job).nullable(),
  applications: rows(application).nullable(),
  interviews: rows(schedule).nullable()
});
export type Snapshot = z.infer<typeof snapshot>;
export type User = z.infer<typeof account>["user"];
