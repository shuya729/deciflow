import { decision, action, run } from "../dist/index.js";
import { createSystemOneClient } from "../dist/system-one.js";

const { SYSTEM_ONE_BASE_URL, SYSTEM_ONE_API_KEY, SYSTEM_ONE_MODEL } = process.env;
const live = Boolean(SYSTEM_ONE_BASE_URL || SYSTEM_ONE_API_KEY || SYSTEM_ONE_MODEL);
if (live && !(SYSTEM_ONE_BASE_URL && SYSTEM_ONE_API_KEY && SYSTEM_ONE_MODEL))
  throw new Error("Set all three SYSTEM_ONE environment variables");

const client = createSystemOneClient({
  baseUrl: SYSTEM_ONE_BASE_URL ?? "https://example.invalid",
  apiKey: SYSTEM_ONE_API_KEY ?? "mock",
  model: SYSTEM_ONE_MODEL ?? "mock",
  // Offline mode exercises the same client and response validation.
  fetch: live ? globalThis.fetch : async (_url, init) => {
    const { state } = JSON.parse(init.body);
    const choice = state.body.includes("?") ? "reply" : state.body.includes("deadline") ? "todo" : "archive";
    return Response.json({ answers: { route: { type: "choice", choice, confidence: 0.95,
      probabilities: Object.fromEntries(["reply","todo","archive","review"].map(k => [k,k === choice ? 0.95 : 0.05/3])) } } });
  },
});

const flow = { start: "classify", nodes: {
  classify: decision({
    evaluate: async email => (await client.evaluate(email, {
      route: { type: "choice", instructions: "Classify this email by the appropriate next action.",
        criteria: { reply: "Needs a reply", todo: "Requires a task", archive: "No action needed", review: "Unclear" } }
    })).route,
    cases: ["reply","todo","archive"].map(next => ({ when: r => r.choice === next && r.confidence >= 0.8, next })),
    default: "review",
  }),
  reply: action(() => "reply"), todo: action(() => "todo"),
  archive: action(() => "archive"), review: action(() => "review"),
}};
const result = await run(flow, { from: "sender@example.com", to: ["recipient@example.com"], bcc: [], body: "deadline tomorrow" }, { maxSteps: 10 });
console.log(JSON.stringify(result, null, 2));
if (result.status !== "completed") process.exitCode = 1;
