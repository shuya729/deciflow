import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defineFlow,
  decision,
  action,
  run,
  createDecisionClient,
} from "../dist/index.js";

test("mixed question types can drive a single transition", async () => {
  const client = createDecisionClient({
    endpoint: "https://example.invalid",
    apiKey: "mock",
    model: "mock",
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
