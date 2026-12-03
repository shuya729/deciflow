import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defineFlow,
  decision,
  action,
  run,
  createDecisionClient,
} from "../dist/index.js";

const clientOptions = {
  endpoint: "https://example.invalid",
  apiKey: "mock",
  model: "mock",
};

test("mixed question types can drive a single transition", async () => {
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async () =>
      Response.json({
        answers: {
          route: {
            type: "choice",
            choice: "reply",
            confidence: 0.9,
            probabilities: { reply: 1 },
          },
          quality: {
            type: "score",
            score: 1,
            confidence: 0.9,
            probabilities: { 1: 1 },
            legend: { 1: "good" },
          },
          urgent: { type: "noul", noul: 0.9 },
        },
      }),
  });
  const flow = defineFlow({
    start: "check",
    nodes: {
      check: decision(
        client.evaluator({
          route: {
            type: "choice",
            instructions: "Route",
            criteria: { reply: null },
          },
          quality: {
            type: "score",
            instructions: "Quality",
            criteria: ["bad", "good"],
          },
          urgent: { type: "noul", instructions: "Urgent?" },
        }),
        {
          cases: [
            {
              when: (a) =>
                a.route.choice === "reply" &&
                a.quality.score === 1 &&
                a.urgent.noul > 0.8,
              next: "custom",
            },
          ],
          default: "review",
        },
      ),
      custom: decision((input) => input.length, {
        cases: [{ when: (n) => n > 0, next: "reply" }],
        default: "review",
      }),
      reply: action(() => "reply"),
      review: action(() => "review"),
    },
  });
  const result = await run(flow, "hello", { maxSteps: 3 });
  assert.equal(result.status, "completed");
  assert.equal(result.output, "reply");
  assert.equal(result.trace.length, 3);
});

test("rejects an unsuccessful HTTP response", async () => {
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async () => new Response(null, { status: 503 }),
  });
  await assert.rejects(
    client.evaluate("hello", {
      urgent: { type: "noul", instructions: "Urgent?" },
    }),
    { message: "Decision API HTTP 503" },
  );
});

test("rejects an answer outside the allowed range", async () => {
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async () =>
      Response.json({ answers: { urgent: { type: "noul", noul: 1.1 } } }),
  });
  await assert.rejects(
    client.evaluate("hello", {
      urgent: { type: "noul", instructions: "Urgent?" },
    }),
    { message: "Invalid answer: urgent" },
  );
});
