/** Chooses and builds the Agent for one bot instance from its bindings. */
import type { Agent } from "@wazootech/computer";
import { createHttpAgent } from "@wazootech/computer/http";
import { createZoAgent, createZoClient, credentialsFromEnv } from "@wazootech/computer/zo";
import type { BotConfig } from "./config.ts";
import type { WorkerEnv } from "./env.ts";

function envRecord(env: WorkerEnv): Record<string, string | undefined> {
  const record: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") record[key] = value;
  }
  return record;
}

/** createAgent returns the configured Agent, failing at startup with a named missing binding. */
export function createAgent(config: BotConfig, env: WorkerEnv): Agent {
  if (config.agent === "zo") {
    const agentId = env.ZO_AGENT_ID;
    if (agentId === undefined || agentId === "") throw new Error("ZO_AGENT_ID is required");
    const credentials = credentialsFromEnv(envRecord(env));
    if (credentials === null)
      throw new Error(
        "ZO_WORKSPACE_ID, ZO_SYSTEM_API_CLIENT_ID and ZO_SYSTEM_API_CLIENT_SECRET are required",
      );
    return createZoAgent(createZoClient(credentials), agentId);
  }

  const apiKey = env.LLM_API_KEY;
  if (apiKey === undefined || apiKey === "") throw new Error("LLM_API_KEY is required");
  return createHttpAgent({
    id: config.name,
    apiBase: config.llmApiBase,
    apiKey,
    model: config.llmModel,
    system: config.system,
  });
}
