import {
  decision,
  action,
  run,
  createDecisionClient,
  defineFlow,
} from "../dist/index.js";

const { DECISION_API_URL, DECISION_API_KEY, DECISION_MODEL } = process.env;
const live = Boolean(DECISION_API_URL || DECISION_API_KEY || DECISION_MODEL);
if (live && !(DECISION_API_URL && DECISION_API_KEY && DECISION_MODEL))
  throw new Error("Set all three DECISION environment variables");

const client = createDecisionClient({
  endpoint: DECISION_API_URL ?? "https://example.invalid",
  apiKey: DECISION_API_KEY ?? "mock",
  model: DECISION_MODEL ?? "mock",
  // Offline mode exercises the same client and response validation.
  fetch: live
    ? globalThis.fetch
    : async (_url, init) => {
        const { state } = JSON.parse(init.body);
        const choice = state.body.includes("?")
          ? "reply"
          : state.body.includes("deadline")
            ? "todo"
            : "archive";
        return Response.json({
          answers: {
            route: {
              type: "choice",
              choice,
              confidence: 0.95,
              probabilities: Object.fromEntries(
                ["reply", "todo", "archive", "review"].map((k) => [
                  k,
                  k === choice ? 0.95 : 0.05 / 3,
                ]),
              ),
            },
          },
        });
      },
});

const flow = defineFlow({
  start: "classify",
  nodes: {
    classify: decision(
      client.evaluator({
        route: {
          type: "choice",
          instructions: "Classify this email by the appropriate next action.",
          criteria: {
            reply: "Needs a reply",
            todo: "Requires a task",
            archive: "No action needed",
            review: "Unclear",
          },
        },
      }),
      {
        cases: ["reply", "todo", "archive"].map((next) => ({
          when: (r) => r.route.choice === next && r.route.confidence >= 0.8,
          next,
        })),
        default: "review",
      },
    ),
    reply: action(() => "reply"),
    todo: action(() => "todo"),
    archive: action(() => "archive"),
    review: action(() => "review"),
  },
});
const result = await run(
  flow,
  {
    from: "sender@example.com",
    to: ["recipient@example.com"],
    bcc: [],
    body: "deadline tomorrow",
  },
  { maxSteps: 10 },
);
console.log(JSON.stringify(result, null, 2));
if (result.status !== "completed") process.exitCode = 1;
