import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface ApplicationConfiguration {
  modelApiKey: string | null;
  databasePath: string;
  mockStreamEnabled: boolean;
  host: string;
  port: number;
  faultInjectionEnabled: boolean;
  instanceIdentifier: string;
}

interface RawEnvironment {
  MODEL_API_KEY: string | undefined;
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

export function loadConfiguration(): ApplicationConfiguration {
  loadDotEnvFile(resolve(process.cwd(), ".env"));
  const environment: RawEnvironment = {
    MODEL_API_KEY: process.env["MODEL_API_KEY"],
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
    databasePath,
    mockStreamEnabled,
    host: environment.HOST ?? "0.0.0.0",
    port,
    faultInjectionEnabled: parseBoolean(environment.FAULT_INJECTION_ENABLED, true),
    instanceIdentifier,
  };
}