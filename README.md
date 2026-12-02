# DecisionFlow

A minimal TypeScript library for composing asynchronous decision models into a graph ending in a terminal action. No runtime dependencies, HTTP server, persistence, CLI, or model SDK dependency.

## Getting started

```sh
npm install
npm test
npm run example
```

```ts
import { decision, action, run, type Flow } from "./src/index.js";

type Email = { from: string; to: string[]; bcc: string[]; body: string };
const flow: Flow<Email, string> = {
  start: "classify",
  nodes: {
    classify: decision<Email, { score: number }>({
      evaluate: async email => ({ score: email.body.includes("?") ? 0.95 : 0.1 }),
      cases: [{ when: r => r.score >= 0.8, next: "reply" }],
      default: "review",
    }),
    reply: action(() => "reply"),
    review: action(() => "review"),
  },
};
const result = await run(flow, { from: "a@example.com", to: [], bcc: [], body: "Hello?" }, { maxSteps: 10 });
```

Replace evaluate with any asynchronous model SDK call. The example uses mock scores, not calibrated probabilities. Cases are evaluated in declaration order; the first match wins. The default is required. Cycles are allowed; maxSteps counts all executed nodes, including the terminal action. Invalid graph references throw before execution. Runtime errors return a failed result with a trace. Actions receive the original input and prior decision trace and terminate execution. Inputs and outputs are retained by reference; callers should treat them as immutable and handle sensitive data before exporting traces. Routing is deterministic given model outputs, not necessarily across model calls.

The email example never sends or modifies real mail. The email example uses the built-in decision client. Set DECISION_API_URL (the full endpoint URL), DECISION_API_KEY and DECISION_MODEL to enable live requests; otherwise it uses mock HTTP. The client expects a JSON request with model, state and questions, and a response with answers. Compatibility with other wire formats is not implied; live interoperability has not yet been verified. Package publication and licensing are not yet configured.
