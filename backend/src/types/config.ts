import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Defaults used when the model keys are absent. The model client strips a trailing
// slash and appends /chat/completions, so the base URL stops at the version segment.
const DEFAULT_MODEL_BASE_URL: string = "https://api.openai.com/v1";
const DEFAULT_MODEL_NAME: string = "gpt-4o-mini";

export interface ApplicationConfiguration {
  modelApiKey: string | null;
  modelBaseUrl: string;
  modelName: string;
  databasePath: string;
  mockStreamEnabled: boolean;
  host: string;
  port: number;
  faultInjectionEnabled: boolean;
  instanceIdentifier: string;
}

interface RawEnvironment {
  MODEL_API_KEY: string | undefined;
  MODEL_BASE_URL: string | undefined;
  MODEL_NAME: string | undefined;
  DATABASE_PATH: string | undefined;
  MOCK_STREAM_ENABLED: string | undefined;
  HOST: string | undefined;
  PORT: string | undefined;
  FAULT_INJECTION_ENABLED: string | undefined;
  INSTANCE_IDENTIFIER: string | undefined;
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
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    const separatorIndex: number = trimmed.indexOf("=");
    if (separatorIndex <= 0) continue;
    const key: string = trimmed.slice(0, separatorIndex).trim();
    const value: string = trimmed.slice(separatorIndex + 1).trim();
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === "true";
}

function parseModelBaseUrl(value: string | undefined): string {
  const candidate: string = (value ?? "").trim();
  const modelBaseUrl: string = candidate.length === 0 ? DEFAULT_MODEL_BASE_URL : candidate;
  let parsed: URL;
  try {
    parsed = new URL(modelBaseUrl);
  } catch {
    throw new Error("The model base URL is invalid. Set MODEL_BASE_URL to an http or https URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("The model base URL is invalid. Set MODEL_BASE_URL to an http or https URL.");
  }
  if (parsed.pathname.replace(/\/+$/, "").endsWith("/chat/completions")) {
    throw new Error("The model base URL must stop at the version segment. Do not include /chat/completions.");
  }
  return modelBaseUrl;
}

function parseModelName(value: string | undefined): string {
  const candidate: string = (value ?? "").trim();
  return candidate.length === 0 ? DEFAULT_MODEL_NAME : candidate;
}

export function loadConfiguration(): ApplicationConfiguration {
  loadDotEnvFile(resolve(process.cwd(), ".env"));
  const environment: RawEnvironment = {
    MODEL_API_KEY: process.env["MODEL_API_KEY"],
    MODEL_BASE_URL: process.env["MODEL_BASE_URL"],
    MODEL_NAME: process.env["MODEL_NAME"],
    DATABASE_PATH: process.env["DATABASE_PATH"],
    MOCK_STREAM_ENABLED: process.env["MOCK_STREAM_ENABLED"],
    HOST: process.env["HOST"],
    PORT: process.env["PORT"],
    FAULT_INJECTION_ENABLED: process.env["FAULT_INJECTION_ENABLED"],
    INSTANCE_IDENTIFIER: process.env["INSTANCE_IDENTIFIER"],
  };
  const mockStreamEnabled: boolean = parseBoolean(environment.MOCK_STREAM_ENABLED, false);
  const modelApiKey: string | null = environment.MODEL_API_KEY ?? null;

  if (!mockStreamEnabled && (modelApiKey === null || modelApiKey.length === 0)) {
    throw new Error("The model API key is missing. Set MODEL_API_KEY or enable MOCK_STREAM_ENABLED.");
  }
  const modelBaseUrl: string = parseModelBaseUrl(environment.MODEL_BASE_URL);
  const modelName: string = parseModelName(environment.MODEL_NAME);
  const databasePath: string = environment.DATABASE_PATH ?? "";
  if (databasePath.length === 0) {
    throw new Error("The database path is missing. Set DATABASE_PATH in the environment.");
  }
  const portText: string = environment.PORT ?? "3000";
  const port: number = Number.parseInt(portText, 10);
  if (Number.isNaN(port) || port <= 0 || port > 65535) {
    throw new Error("The port value is invalid. Set PORT to a number between 1 and 65535.");
  }
  const instanceIdentifier: string = environment.INSTANCE_IDENTIFIER ?? `instance-${port}`;
  return {
    modelApiKey,
    modelBaseUrl,
    modelName,
    databasePath,
    mockStreamEnabled,
    host: environment.HOST ?? "0.0.0.0",
    port,
    faultInjectionEnabled: parseBoolean(environment.FAULT_INJECTION_ENABLED, true),
    instanceIdentifier,
  };
}
