# DeciFlow

DeciFlow is a TypeScript library for running workflows that branch or loop based on decision results.

## Quick start

Use Node.js 22 or 24 and ESM. Build an installable package from source.

```sh
git clone https://github.com/shuya729/deciflow.git
cd deciflow
npm ci
npm pack
```

In your project, run `npm install /path/to/deciflow-0.1.0.tgz` with the path to the tarball printed by `npm pack`.

Save this as `quickstart.mjs` in your project and run `node quickstart.mjs`. It prints `Reply to the message`.

```js
import { action, decision, defineFlow, run } from "deciflow";

const flow = defineFlow({
  start: "check",
  nodes: {
    check: decision((message) => message.endsWith("?"), {
      cases: [{ when: (isQuestion) => isQuestion, next: "reply" }],
      default: "archive",
    }),
    reply: action(() => "Reply to the message"),
    archive: action(() => "Archive the message"),
  },
});

const result = await run(flow, "Can you send an update?");
if (result.status === "completed") console.log(result.output);
```

## Running a flow

A decision takes the first matching branch in declaration order, or its `default` branch if none match. An action ends the flow.

Decision evaluators and action callbacks receive `(input, history)`, with prior decisions from the current run in execution order. Treat `history` as read-only and use it during the callback, as later steps append to the same array.

`run()` returns a `trace` and one of these statuses.

- `completed` with the action's `output`.
- `maxSteps` if the step budget runs out before an action completes.
- `failed` with the `error` if a decision or action throws or rejects, or a branch condition throws.

Execution has no step limit by default. For flows that can loop, pass `{ maxSteps: 10 }` as the third argument. Each decision or action execution counts as one step. An invalid `maxSteps` (anything other than a positive safe integer when provided) or an unknown start or target node causes the returned promise to reject before execution.

From the checkout, run `npm run example` to try the [email classification example](examples/email.mjs) offline. With a live endpoint, the decision client sends the input to the configured API. The result's `trace` also contains the input.

Set a per-request deadline with `createDecisionClient({ endpoint, apiKey, model, timeoutMs: 3_000 })`. This optional deadline covers reading the response body. If `evaluate()` also receives an abort signal, either can cancel the request.
