import { z } from "zod";

const EnvSchema = z.object({
  MONGODB_URI: z.string().url().min(1),
  MONGODB_DB_DEFAULT: z.string().default("admin"),
  READ_ONLY: z.string().default("true")
});

export const env = EnvSchema.parse(process.env);
export const READ_ONLY = env.READ_ONLY === "true";
