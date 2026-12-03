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
test("action failure", async () => {
  const r = await run(
    {
      start: "a",
      nodes: {
        a: action(() => {
          throw Error("oops");
        }),
      },
    },
    null,
    { maxSteps: 1 },
  );
  assert.equal(r.status, "failed");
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
