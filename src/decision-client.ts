export type State = string | object | readonly string[];
export type Question =
  | {
      type: "choice";
      instructions: State;
      criteria: Record<string, State | null>;
    }
  | { type: "score"; instructions: State; criteria: readonly State[] }
  | {
      type: "noul";
      instructions: State;
      criteria?: { true?: State; false?: State };
    };
type ChoiceAnswer = {
  type: "choice";
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
};
type ScoreAnswer = {
  type: "score";
  score: number;
  probabilities: Record<string, number>;
  confidence: number;
  legend: Record<string, string>;
};
type NoulAnswer = { type: "noul"; noul: number };
type Answer<Q extends Question> = Q extends { type: "choice" }
  ? ChoiceAnswer
  : Q extends { type: "score" }
    ? ScoreAnswer
    : NoulAnswer;
export type Answers<Q extends Record<string, Question>> = {
  [K in keyof Q]: Answer<Q[K]>;
};
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const probability = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const probabilities = (v: unknown) =>
  record(v) && Object.values(v).every(probability);
export function createDecisionClient(options: {
  endpoint: string;
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}) {
  const endpoint = new URL(options.endpoint);
  if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:")
    throw new Error("Invalid protocol");
  const request = options.fetch ?? globalThis.fetch;
  const { timeoutMs } = options;
  if (
    timeoutMs !== undefined &&
    (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647)
  )
    throw new RangeError("timeoutMs must be an integer from 1 to 2147483647");

  const client = {
    async evaluate<const Q extends Record<string, Question>>(
      state: State,
      questions: Q,
      signal?: AbortSignal,
    ): Promise<Answers<Q>> {
      let requestSignal = signal;
      if (timeoutMs !== undefined) {
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        requestSignal = signal
          ? AbortSignal.any([signal, timeoutSignal])
          : timeoutSignal;
      }

      const response = await request(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: options.model, state, questions }),
        signal: requestSignal,
        redirect: "error",
      });
      if (!response.ok) throw new Error(`Decision API HTTP ${response.status}`);
      const body: unknown = await response.json();
      if (!record(body) || !record(body.answers))
        throw new Error("Invalid Decision API response");
      for (const [id, q] of Object.entries(questions)) {
        const a = body.answers[id];
        if (!record(a) || a.type !== q.type)
          throw new Error(`Invalid answer: ${id}`);
        const valid =
          q.type === "noul"
            ? probability(a.noul)
            : q.type === "choice"
              ? typeof a.choice === "string" &&
                Object.hasOwn(q.criteria, a.choice) &&
                probability(a.confidence) &&
                probabilities(a.probabilities)
              : typeof a.score === "number" &&
                Number.isFinite(a.score) &&
                a.score >= 0 &&
                a.score < q.criteria.length &&
                probability(a.confidence) &&
                probabilities(a.probabilities) &&
                record(a.legend) &&
                Object.values(a.legend).every((v) => typeof v === "string");
        if (!valid) throw new Error(`Invalid answer: ${id}`);
      }
      return body.answers as Answers<Q>;
    },
  };
  return {
    ...client,
    evaluator<const Q extends Record<string, Question>>(questions: Q) {
      return (state: State): Promise<Answers<Q>> =>
        client.evaluate(state, questions);
    },
  };
}
