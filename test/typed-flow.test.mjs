import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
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
const urgentQuestions = { urgent: { type: "noul", instructions: "Urgent?" } };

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
  await assert.rejects(client.evaluate("hello", urgentQuestions), {
    message: "Decision API HTTP 503",
  });
});

test("rejects an answer outside the allowed range", async () => {
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async () =>
      Response.json({ answers: { urgent: { type: "noul", noul: 1.1 } } }),
  });
  await assert.rejects(client.evaluate("hello", urgentQuestions), {
    message: "Invalid answer: urgent",
  });
});

test("rejects invalid JSON and missing answers", async (t) => {
  const responses = [
    ["invalid JSON", new Response("{"), SyntaxError],
    [
      "missing answer",
      Response.json({ answers: {} }),
      { message: "Invalid answer: urgent" },
    ],
  ];
  for (const [name, response, expected] of responses) {
    await t.test(name, async () => {
      const client = createDecisionClient({
        ...clientOptions,
        fetch: async () => response,
      });
      await assert.rejects(client.evaluate("hello", urgentQuestions), expected);
    });
  }
});

test("propagates transport failures", async () => {
  const failure = new TypeError("fetch failed");
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async () => {
      throw failure;
    },
  });
  await assert.rejects(
    client.evaluate("hello", urgentQuestions),
    (error) => error === failure,
  );
});

test("applies a fresh deadline through response body reads", async () => {
  const signals = [];
  const client = createDecisionClient({
    ...clientOptions,
    timeoutMs: 10,
    fetch: async (_, { signal }) => {
      signals.push(signal);
      const stream = new ReadableStream({
        async pull(controller) {
          try {
            await delay(1_000, undefined, { signal });
            controller.close();
          } catch {
            controller.error(signal.reason);
          }
        },
      });
      return new Response(stream);
    },
  });

  const controller = new AbortController();
  await assert.rejects(
    client.evaluate("hello", urgentQuestions, controller.signal),
    { name: "TimeoutError" },
  );
  assert.equal(controller.signal.aborted, false);
  await assert.rejects(client.evaluator(urgentQuestions)("hello"), {
    name: "TimeoutError",
  });
  assert.notEqual(signals[0], signals[1]);
});

test("honors caller cancellation with and without a client deadline", async () => {
  for (const timeoutMs of [undefined, 1_000]) {
    const controller = new AbortController();
    const cancellation = new Error("caller cancelled");
    const fetch = async (_, { signal }) => {
      assert.equal(signal.aborted, false);
      controller.abort(cancellation);
      signal.throwIfAborted();
      throw new Error("expected the request to be aborted");
    };
    const client = createDecisionClient({ ...clientOptions, fetch, timeoutMs });
    await assert.rejects(
      client.evaluate("hello", urgentQuestions, controller.signal),
      (error) => error === cancellation,
    );
  }
});

test("omits the request signal by default", async () => {
  const client = createDecisionClient({
    ...clientOptions,
    fetch: async (_, { signal }) => {
      assert.equal(signal, undefined);
      return Response.json({
        answers: { urgent: { type: "noul", noul: 0.5 } },
      });
    },
  });
  const answers = await client.evaluate("hello", urgentQuestions);
  assert.equal(answers.urgent.noul, 0.5);
});

test("rejects invalid client timeouts", () => {
  for (const timeoutMs of [0, -1, 1.5, NaN, Infinity, 2_147_483_648]) {
    assert.throws(() => createDecisionClient({ ...clientOptions, timeoutMs }), {
      name: "RangeError",
      message: /timeoutMs/,
    });
  }
});
