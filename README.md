# DecisionFlow

DecisionFlow is a TypeScript library for running workflows that branch or loop based on decision results.

## Quick start

In this repository, use Node.js 22 or 24 and run:

```sh
npm ci
npm run build
```

Save this as `quickstart.mjs` in the repository root:

```js
import { action, decision, defineFlow, run } from "decision-flow";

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

Run `node quickstart.mjs`. It prints `Reply to the message`.

A decision takes the first matching branch or follows its `default` branch. An action ends the flow and returns its output. For flows that can loop, pass `{ maxSteps: 10 }` as the third argument to `run` to limit execution.

Run `npm run example` to try the bundled [email classification example](examples/email.mjs) offline.
