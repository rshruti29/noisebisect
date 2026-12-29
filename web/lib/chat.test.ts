import assert from "node:assert/strict";
import { test } from "node:test";
import { answer } from "./chat.ts";

const reviews = [{ id: "abc", explanation: "the tool text changed" }];

function ask(body: unknown, visitor: string): Request {
  return new Request("http://site/api/chat", {
    method: "POST",
    headers: { "x-forwarded-for": visitor },
    body: JSON.stringify(body),
  });
}

const good = { message: "Why?", review_id: "abc" };

test("sends the review to Groq and returns the answer in the page's format", async (t) => {
  const call = t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: "Line one\n\nLine two" } }] }));
  const res = await answer(ask(good, "a"), reviews, "secret");
  assert.equal(await res.text(), 'data: "Line one\\n\\nLine two"\n\nevent: done\ndata: {}\n\n');
  const init = (call.mock.calls[0].arguments as unknown as [string, RequestInit])[1];
  assert.match(String(init.body), /the tool text changed/);
  assert.equal((init.headers as Record<string, string>).Authorization, "Bearer secret");
});

test("refuses bad requests without calling Groq", async (t) => {
  const call = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  assert.equal((await answer(ask(good, "b"), reviews, undefined)).status, 503);
  assert.equal((await answer(ask(null, "b"), reviews, "k")).status, 422);
  assert.equal((await answer(ask({ ...good, message: "x".repeat(4001) }, "b"), reviews, "k")).status, 422);
  assert.equal((await answer(ask({ ...good, review_id: "nope" }, "b"), reviews, "k")).status, 404);
  assert.equal(call.mock.callCount(), 0);
});

test("limits each visitor on their own", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: "ok" } }] }));
  for (let i = 0; i < 10; i++) assert.equal((await answer(ask(good, "c"), reviews, "k")).status, 200);
  assert.equal((await answer(ask(good, "c"), reviews, "k")).status, 429);
  assert.equal((await answer(ask(good, "d"), reviews, "k")).status, 200);
});

test("hides Groq's error text from visitors", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => new Response("org_123 bad key", { status: 401 }));
  const res = await answer(ask(good, "e"), reviews, "k");
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /org_123/);
});
