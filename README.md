# DecisionFlow

A minimal TypeScript library for composing asynchronous decision models into a graph ending in a terminal action. Includes an optional HTTP decision client and has no runtime dependencies.

## Getting started

```sh
npm install
npm test
npm run example
```

The [email classification example](examples/email.mjs) runs offline by default. To use a live model, set `DECISION_API_URL` (full endpoint URL), `DECISION_API_KEY`, and `DECISION_MODEL`.

```ts
import { createDecisionClient, decision, action, run, defineFlow } from "./src/index.js";

const client = createDecisionClient({
  endpoint: "https://example.com/decisions",
  apiKey: "your-api-key",
  model: "your-model",
});

const flow = defineFlow({
  start: "classify",
  nodes: {
    classify: decision(client.evaluator({
        route: {
          type: "choice",
          instructions: "Does this message require a reply?",
          criteria: { reply: "Needs a reply", review: "Unclear or no reply needed" },
        },
      }), {
      cases: [{ when: r => r.route.choice === "reply" && r.route.confidence >= 0.8, next: "reply" }],
      default: "review",
    }),
    reply: action(() => "reply"),
    review: action(() => "review"),
  },
});

const result = await run(flow, "Hello?");
```

The client sends `model`, `state`, and `questions` as JSON and expects `answers`. Custom asynchronous evaluation functions are also supported.

Cases are evaluated in declaration order; the first match wins. The default is required. Cycles are allowed. Execution has no step limit by default; optional `maxSteps` counts all executed nodes, including the terminal action. Set it when cycles may otherwise run indefinitely. Invalid graph references throw before execution. Runtime errors return a failed result with a trace. Actions receive the original input and prior decision trace and terminate execution. Inputs and outputs are retained by reference; callers should treat them as immutable and handle sensitive data before exporting traces. Routing is deterministic given model outputs, not necessarily across model calls.

The email example never sends or modifies real mail.
