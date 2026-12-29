/** Chat for the public site. Same request and reply format as /api/chat in the Python API. */

const MODEL = "openai/gpt-oss-20b";
const PER_DAY = 10;

// shortcut: counts live in one server instance and reset with it, move to a shared store if the quota is abused
let day = "";
const used = new Map<string, number>();

function overLimit(visitor: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    used.clear();
  }
  const n = (used.get(visitor) ?? 0) + 1;
  used.set(visitor, n);
  return n > PER_DAY;
}

function fail(status: number, detail: string): Response {
  return Response.json({ detail }, { status });
}

export async function answer(req: Request, reviews: { id: string }[], key: string | undefined): Promise<Response> {
  if (!key) return fail(503, "The chat is not set up on this site.");
  const body = (await req.json().catch(() => null)) as { message?: unknown; review_id?: unknown } | null;
  const message = body?.message;
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return fail(422, "Ask a question of up to 4000 characters.");
  }
  const review = reviews.find((r) => r.id === body?.review_id);
  if (!review) return fail(404, "unknown review");
  if (overLimit(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "")) {
    return fail(429, "You have used today's questions. Please come back tomorrow.");
  }

  let text: unknown;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        reasoning_effort: "low",
        max_completion_tokens: 1024, // includes the model's hidden reasoning
        messages: [
          {
            role: "system",
            content:
              "You help a developer understand a change to an AI agent. Use only the facts below. " +
              "If they do not answer the question, say so. Be brief. Write plain text, no Markdown.\n" +
              JSON.stringify(review).slice(0, 8000),
          },
          { role: "user", content: message },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) return fail(429, "The chat is busy or out of free questions. Please try again later.");
    if (!res.ok) {
      console.error(`Groq replied ${res.status}: ${(await res.text()).slice(0, 500)}`);
      return fail(502, "The chat model is not available right now.");
    }
    text = ((await res.json()) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
  } catch (e) {
    console.error("Groq request failed:", e);
    return fail(502, "The chat model is not available right now.");
  }
  if (typeof text !== "string" || !text.trim()) return fail(502, "The chat model gave no answer. Please try again.");
  return new Response(`data: ${JSON.stringify(text.trim())}\n\nevent: done\ndata: {}\n\n`, {
    headers: { "Content-Type": "text/event-stream" },
  });
}
