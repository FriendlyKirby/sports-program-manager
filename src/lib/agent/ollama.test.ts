import { describe, expect, it, vi } from "vitest";
import { createOllamaClient, OllamaUnavailableError } from "./ollama";

const opts = { baseUrl: "http://localhost:11434", model: "qwen2.5:7b" };
const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("createOllamaClient", () => {
  it("gives a clear error when Ollama isn't running", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = createOllamaClient({ ...opts, fetchImpl });
    const err = await client.chat([], []).catch((e) => e);
    expect(err).toBeInstanceOf(OllamaUnavailableError);
    expect(err.message).toMatch(/Can't reach Ollama.*ollama pull qwen2.5:7b/);
  });

  it("tells you to pull the model when it's missing", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(404, { error: "model 'qwen2.5:7b' not found" }));
    const client = createOllamaClient({ ...opts, fetchImpl });
    await expect(client.chat([], [])).rejects.toThrow(/ollama pull qwen2.5:7b/);
  });

  it("sends a non-streaming request with tools and parses tool calls", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        message: { role: "assistant", content: "", tool_calls: [{ function: { name: "list_teams", arguments: "{}" } }] },
      }),
    );
    const client = createOllamaClient({ ...opts, fetchImpl });
    const reply = await client.chat([{ role: "user", content: "teams?" }], []);

    expect(reply.tool_calls).toEqual([{ function: { name: "list_teams", arguments: {} } }]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://localhost:11434/api/chat");
    expect(JSON.parse(init.body)).toMatchObject({ model: "qwen2.5:7b", stream: false });
  });
});
