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
