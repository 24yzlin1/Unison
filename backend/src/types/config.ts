import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Defaults for the model gateway. The client appends /chat/completions to the
// base URL, so the configured value must stop at the version segment.
const DEFAULT_MODEL_BASE_URL: string = "https://api.deepseek.com/v1";
const DEFAULT_MODEL_NAME: string = "deepseek-chat";
const DEFAULT_IDENTITY_TIME_TO_LIVE_HOURS: number = 24;
const DEFAULT_AI_TRIGGER_AFTER_MESSAGES: number = 3;
const DEFAULT_AI_TRIGGER_PROBABILITY: number = 0.6;
const DEFAULT_AI_COOLDOWN_SECONDS: number = 10;
const MILLISECONDS_PER_HOUR: number = 60 * 60 * 1000;
const MILLISECONDS_PER_SECOND: number = 1000;

export interface ApplicationConfiguration {
  modelApiKey: string;
  modelBaseUrl: string;
  modelName: string;
  databasePath: string;
  host: string;
  port: number;
  instanceIdentifier: string;
  identityTimeToLiveMilliseconds: number;
  aiTriggerAfterMessages: number;
  aiTriggerProbability: number;
  aiCooldownMilliseconds: number;
}

function loadDotEnvFile(path: string): void {
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of content.split("\n")) {
    const trimmed: string = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    const separatorIndex: number = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const key: string = trimmed.slice(0, separatorIndex).trim();
    const value: string = trimmed.slice(separatorIndex + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseRequiredString(value: string | undefined, key: string): string {
  const candidate: string = (value ?? "").trim();
  if (candidate.length === 0) {
    throw new Error(
      `The ${key} value is missing. Set ${key} in the environment.`,
    );
  }
  return candidate;
}

function parseModelBaseUrl(value: string | undefined): string {
  const candidate: string = (value ?? "").trim();
  const modelBaseUrl: string =
    candidate.length === 0 ? DEFAULT_MODEL_BASE_URL : candidate;
  let parsed: URL;
  try {
    parsed = new URL(modelBaseUrl);
  } catch {
    throw new Error(
      "The model base URL is invalid. Set MODEL_BASE_URL to an http or https URL.",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      "The model base URL is invalid. Set MODEL_BASE_URL to an http or https URL.",
    );
  }
  if (parsed.pathname.replace(/\/+$/, "").endsWith("/chat/completions")) {
    throw new Error(
      "The model base URL must stop at the version segment. Do not include /chat/completions.",
    );
  }
  return modelBaseUrl;
}

function parseNumberWithRange(
  value: string | undefined,
  fallback: number,
  key: string,
  minimum: number,
  maximum: number,
  integerOnly: boolean,
): number {
  const candidate: string = (value ?? "").trim();
  if (candidate.length === 0) {
    return fallback;
  }
  const parsed: number = Number(candidate);
  if (!Number.isFinite(parsed)) {
    throw new Error(`The ${key} value is invalid. Set ${key} to a number.`);
  }
  if (integerOnly && !Number.isInteger(parsed)) {
    throw new Error(`The ${key} value is invalid. Set ${key} to an integer.`);
  }
  if (parsed < minimum || parsed > maximum) {
    throw new Error(
      `The ${key} value is invalid. Set ${key} to a number between ${minimum} and ${maximum}.`,
    );
  }
  return parsed;
}

export function loadConfiguration(): ApplicationConfiguration {
  loadDotEnvFile(resolve(process.cwd(), ".env"));

  const modelApiKey: string = parseRequiredString(
    process.env["MODEL_API_KEY"],
    "MODEL_API_KEY",
  );
  const modelBaseUrl: string = parseModelBaseUrl(process.env["MODEL_BASE_URL"]);
  const modelNameCandidate: string = (process.env["MODEL_NAME"] ?? "").trim();
  const modelName: string =
    modelNameCandidate.length === 0 ? DEFAULT_MODEL_NAME : modelNameCandidate;
  const databasePath: string = parseRequiredString(
    process.env["DATABASE_PATH"],
    "DATABASE_PATH",
  );
  const host: string = (process.env["HOST"] ?? "0.0.0.0").trim();
  const port: number = parseNumberWithRange(
    process.env["PORT"],
    3000,
    "PORT",
    1,
    65535,
    true,
  );
  const identityTimeToLiveHours: number = parseNumberWithRange(
    process.env["IDENTITY_TTL_HOURS"],
    DEFAULT_IDENTITY_TIME_TO_LIVE_HOURS,
    "IDENTITY_TTL_HOURS",
    1,
    24 * 30,
    true,
  );
  const aiTriggerAfterMessages: number = parseNumberWithRange(
    process.env["AI_TRIGGER_AFTER_MESSAGES"],
    DEFAULT_AI_TRIGGER_AFTER_MESSAGES,
    "AI_TRIGGER_AFTER_MESSAGES",
    1,
    100,
    true,
  );
  const aiTriggerProbability: number = parseNumberWithRange(
    process.env["AI_TRIGGER_PROBABILITY"],
    DEFAULT_AI_TRIGGER_PROBABILITY,
    "AI_TRIGGER_PROBABILITY",
    0,
    1,
    false,
  );
  const aiCooldownSeconds: number = parseNumberWithRange(
    process.env["AI_COOLDOWN_SECONDS"],
    DEFAULT_AI_COOLDOWN_SECONDS,
    "AI_COOLDOWN_SECONDS",
    0,
    24 * 60 * 60,
    true,
  );

  return {
    modelApiKey,
    modelBaseUrl,
    modelName,
    databasePath,
    host,
    port,
    instanceIdentifier: `instance-${port}`,
    identityTimeToLiveMilliseconds:
      identityTimeToLiveHours * MILLISECONDS_PER_HOUR,
    aiTriggerAfterMessages,
    aiTriggerProbability,
    aiCooldownMilliseconds: aiCooldownSeconds * MILLISECONDS_PER_SECOND,
  };
}
