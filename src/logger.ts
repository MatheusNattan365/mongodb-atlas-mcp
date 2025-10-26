import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: undefined, // omit pid/hostname for MCP cleaner logs
  redact: { paths: ["MONGODB_URI"], censor: "[REDACTED]" }
});

export function withReqId(bindings: Record<string, unknown>) {
  return logger.child(bindings);
}
