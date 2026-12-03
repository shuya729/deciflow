import test from "node:test";
import assert from "node:assert/strict";
import { decision, action, run } from "../dist/index.js";
const flow = {
  start: "d",
  nodes: {
    d: decision(async (x) => x, {
      cases: [{ when: (x) => x >= 0.8, next: "a" }],
      default: "b",
    }),
    a: action(() => "yes"),
    b: action(() => "review"),
  },
};
test("threshold and trace", async () => {
  const r = await run(flow, 0.8, { maxSteps: 2 });
  assert.equal(r.output, "yes");
  assert.deepEqual(
    r.trace.map((x) => x.node),
    ["d", "a"],
  );
});
test("default", async () =>
  assert.equal((await run(flow, 0.3, { maxSteps: 2 })).output, "review"));

test("the first matching branch wins when conditions overlap", async () => {
  const result = await run(
    {
      start: "d",
      nodes: {
        ...flow.nodes,
        d: decision((score) => score, {
          cases: [
            { when: (score) => score >= 0.8, next: "a" },
            { when: (score) => score >= 0.5, next: "b" },
          ],
          default: "b",
        }),
      },
    },
    0.9,
  );
  assert.equal(result.status, "completed");
  assert.equal(result.output, "yes");
  assert.equal(result.trace[0].next, "a");
});

test("cycle limit", async () => {
  const r = await run(
    {
      start: "d",
      nodes: { d: decision(() => 0, { cases: [], default: "d" }) },
    },
    null,
    { maxSteps: 3 },
  );
  assert.equal(r.status, "maxSteps");
  assert.equal(r.trace.length, 3);
});

test("evaluators and the action share history within concurrent runs", async () => {
  const histories = new Map();
  const retry = decision(
    (limit, history) => {
      assert.equal(history, histories.get(limit) ?? history);
      histories.set(limit, history);
      return history.length + 1 < limit;
    },
    {
      cases: [{ when: (again) => again, next: "retry" }],
      default: "done",
    },
  );
  const done = action((limit, history) => {
    assert.equal(history, histories.get(limit));
    assert.ok(history.every(({ input }) => input === limit));
    return history.map(({ next }) => next);
  });
  const retryFlow = { start: "retry", nodes: { retry, done } };

  const [firstRun, secondRun] = await Promise.all([
    run(retryFlow, 3, { maxSteps: 4 }),
    run(retryFlow, 1, { maxSteps: 2 }),
  ]);
  assert.equal(firstRun.status, "completed");
  assert.deepEqual(firstRun.output, ["retry", "retry", "done"]);
  assert.equal(secondRun.status, "completed");
  assert.deepEqual(secondRun.output, ["done"]);
  assert.notEqual(histories.get(3), histories.get(1));
});

test("decision failures preserve prior trace and stop execution", async (t) => {
  const error = new Error("decision failed");
  const failures = {
    "evaluation rejects": decision(
      async () => {
        throw error;
      },
      {
        cases: [],
        default: "done",
      },
    ),
    "condition throws": decision(() => true, {
      cases: [
        {
          when: () => {
            throw error;
          },
          next: "done",
        },
      ],
      default: "done",
    }),
  };

  for (const [name, failingDecision] of Object.entries(failures)) {
    await t.test(name, async () => {
      const finish = t.mock.fn(() => "done");
      const result = await run(
        {
          start: "first",
          nodes: {
            first: decision(() => 1, { cases: [], default: "check" }),
            check: failingDecision,
            done: action(finish),
          },
        },
        "hello",
      );
      assert.equal(result.status, "failed");
      assert.equal(result.error, error);
      assert.deepEqual(result.trace, [
        {
          kind: "decision",
          node: "first",
          input: "hello",
          output: 1,
          next: "check",
        },
        { kind: "error", node: "check", input: "hello", error },
      ]);
      assert.equal(finish.mock.callCount(), 0);
    });
  }
});

test("action failure", async () => {
  const error = new Error("oops");
  const r = await run(
    {
      start: "a",
      nodes: {
        a: action(() => {
          throw error;
        }),
      },
    },
    null,
    { maxSteps: 1 },
  );
  assert.equal(r.status, "failed");
  assert.equal(r.error, error);
  assert.deepEqual(r.trace, [{ kind: "error", node: "a", input: null, error }]);
});
test("invalid target", async () =>
  assert.rejects(
    run(
      {
        start: "d",
        nodes: { d: decision(() => 0, { cases: [], default: "missing" }) },
      },
      null,
      { maxSteps: 1 },
    ),
  ));

test("no step limit by default", async () => {
  let count = 0;
  const f = {
    start: "d",
    nodes: {
      d: decision(() => ++count, {
        cases: [{ when: (n) => n < 150, next: "d" }],
        default: "a",
      }),
      a: action(() => "done"),
    },
  };
  const r = await run(f, null);
  assert.equal(r.status, "completed");
  assert.equal(r.trace.length, 151);
});
test("empty options and explicit limit", async () => {
  assert.equal((await run(flow, 0.8, {})).status, "completed");
  assert.equal((await run(flow, 0.8, { maxSteps: 1 })).status, "maxSteps");
  await assert.rejects(run(flow, 0.8, { maxSteps: 0 }), RangeError);
});
