import {
  defineFlow,
  decision,
  action,
  run,
  createDecisionClient,
} from "../src/index.js";
const client = createDecisionClient({
  endpoint: "https://example.invalid",
  apiKey: "",
  model: "",
  timeoutMs: 3_000,
});
const check = decision(
  client.evaluator({
    route: { type: "choice", instructions: "Route", criteria: { reply: null } },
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
        when: (a) => {
          const choice: string = a.route.choice;
          const score: number = a.quality.score;
          const noul: number = a.urgent.noul;
          // @ts-expect-error score answers do not have a choice
          a.quality.choice;
          return choice === "reply" && score > 0 && noul > 0.8;
        },
        next: "reply",
      },
    ],
    default: "review",
  },
);
const nodes = {
  check,
  reply: action(() => "reply"),
  review: action(() => "review"),
};
const flow = defineFlow({ start: "check", nodes });
void run(flow, "hello");
void run(flow, "hello", { maxSteps: 3 });
// @ts-expect-error unknown start
defineFlow({ start: "missing", nodes });
// @ts-expect-error unknown transition
defineFlow({ start: "check", nodes: { check, reply: nodes.reply } });

const historyAware = decision(
  (input: string, history) => {
    // @ts-expect-error decision history is read-only
    history.pop();
    // @ts-expect-error decision history entries are read-only
    history[0].next = "review";
    const previousInput: string = history[0]?.input ?? input;
    return previousInput.length;
  },
  {
    cases: [{ when: (length) => length > 0, next: "reply" }],
    default: "review",
  },
);
void historyAware.evaluate("hello", []);
// @ts-expect-error direct evaluation requires a history
void historyAware.evaluate("hello");
void run(
  defineFlow({ start: "check", nodes: { ...nodes, check: historyAware } }),
  "hello",
);
