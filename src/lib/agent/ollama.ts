import type { LlmClient, LlmMessage, LlmToolCall, LlmToolSchema } from "./types";

/** Thrown when Ollama can't be reached or the model isn't installed. Shown to the user as-is. */
export class OllamaUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OllamaUnavailableError";
  }
}

interface OllamaOptions {
  baseUrl: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch; // injectable for tests
}

interface OllamaChatResponse {
  message?: { role: string; content?: string; tool_calls?: { function: { name: string; arguments: unknown } }[] };
  error?: string;
}

/**
 * Minimal client for Ollama's local /api/chat endpoint (non-streaming, with
 * tool calling). Runs entirely on the developer's machine: free, and no
 * program data is sent to a third-party AI provider.
 */
export function createOllamaClient({ baseUrl, model, timeoutMs = 120_000, fetchImpl = fetch }: OllamaOptions): LlmClient {
  return {
    async chat(messages: LlmMessage[], tools: LlmToolSchema[]): Promise<LlmMessage> {
      let res: Response;
      try {
        res = await fetchImpl(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages, tools, stream: false, options: { temperature: 0.2 } }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
          throw new OllamaUnavailableError(`Ollama did not answer within ${timeoutMs / 1000}s. The model may still be loading; try again.`);
        }
        throw new OllamaUnavailableError(
          `Can't reach Ollama at ${baseUrl}. Is it running? Install it from https://ollama.com, then run "ollama pull ${model}".`,
        );
      }

      const body = (await res.json().catch(() => ({}))) as OllamaChatResponse;
      if (!res.ok) {
        if (res.status === 404 || /not found/i.test(body.error ?? "")) {
          throw new OllamaUnavailableError(`The model "${model}" isn't installed. Run: ollama pull ${model}`);
        }
        throw new Error(`Ollama error (HTTP ${res.status}): ${body.error ?? "unknown error"}`);
      }
      if (!body.message) throw new Error("Ollama returned no message");

      return {
        role: "assistant",
        content: body.message.content ?? "",
        tool_calls: body.message.tool_calls?.map(normalizeToolCall),
      };
    },
  };
}

/** Some models return arguments as a JSON string instead of an object. */
function normalizeToolCall(call: { function: { name: string; arguments: unknown } }): LlmToolCall {
  let args = call.function.arguments;
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  const isObject = typeof args === "object" && args !== null && !Array.isArray(args);
  return { function: { name: call.function.name, arguments: isObject ? (args as Record<string, unknown>) : {} } };
}
