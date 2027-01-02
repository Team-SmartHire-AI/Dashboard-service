import "dotenv/config";
import { z } from "zod";
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => {
    const u = new URL(value);
    return !u.username && !u.password && !u.hash && !u.search && u.pathname === "/";
  })
  .transform((value) => new URL(value).origin);
const config = z.object({
  FRONTEND_ORIGIN: origin.default("http://localhost:5173"),
  STALE_RETENTION_SECONDS: z.coerce.number().int().min(301).max(86400).default(86400),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().max(65535).default(3006),
  IDENTITY_SERVICE_URL: origin.default("http://localhost:3001"),
  RECRUITER_SERVICE_URL: origin.default("http://localhost:3002"),
  INTERVIEW_SERVICE_URL: origin.default("http://localhost:3004"),
  DASHBOARD_TOKEN_TTL_SECONDS: z.coerce.number().int().min(1).max(60).default(30),
  DASHBOARD_PRIVATE_KEY: z.string().min(1),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
  RABBITMQ_URL: z.string().regex(/^amqps?:\/\//),
  DASHBOARD_TIMEOUT_MS: z.coerce.number().int().min(100).max(4000).default(3500),
  READ_MODEL_TTL_SECONDS: z.coerce.number().int().min(1).max(300).default(30)
});
export type Config = z.infer<typeof config>;
export function configuration() {
  return config.parse(process.env);
}
