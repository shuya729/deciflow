type Awaitable<T> = T | Promise<T>;
export type Decision<I, O, N extends string = string> = {
  kind: "decision";
  evaluate: (input: I, trace?: readonly DecisionTrace<I>[]) => Awaitable<O>;
  cases: readonly { when: (output: O) => boolean; next: N }[];
  default: N;
};
export type Action<I, R> = {
  kind: "action";
  execute: (input: I, trace: readonly DecisionTrace<I>[]) => Awaitable<R>;
};
export type DecisionTrace<I> = {
  node: string;
  kind: "decision";
  input: I;
  output: unknown;
  next: string;
};
export type Trace<I, R> =
  | DecisionTrace<I>
  | { node: string; kind: "action"; input: I; output: R }
  | { node: string; kind: "error"; input: I; error: unknown };
export type Result<I, R> =
  | { status: "completed"; output: R; trace: readonly Trace<I, R>[] }
  | { status: "maxSteps"; trace: readonly Trace<I, R>[] }
  | { status: "failed"; error: unknown; trace: readonly Trace<I, R>[] };

// Erase the model output only after binding its typed predicates.
export function decision<I, O, const N extends string>(
  evaluate: (input: I, trace: readonly DecisionTrace<I>[]) => Awaitable<O>,
  node: {
    cases: readonly { when: (output: O) => boolean; next: N }[];
    default: N;
  },
): Decision<I, unknown, N> {
  return {
    kind: "decision",
    evaluate(input, trace = []) {
      return evaluate.call(this, input, trace);
    },
    default: node.default,
    cases: node.cases.map((c) => ({
      next: c.next,
      when: (output) => c.when(output as O),
    })),
  };
}
export function action<I, R>(execute: Action<I, R>["execute"]): Action<I, R> {
  return { kind: "action", execute };
}
export type Flow<I, R> = {
  start: string;
  nodes: Readonly<Record<string, Decision<I, unknown> | Action<I, R>>>;
};
// Preserve literal node names and validate all statically known targets.
type Targets<T> = T extends {
  kind: "decision";
  default: infer N;
  cases: readonly { next: infer C }[];
}
  ? N | C
  : never;
type InvalidTargets<N> = Exclude<Targets<N[keyof N]>, keyof N>;
export function defineFlow<
  const N extends Record<string, { kind: "decision" | "action" }>,
>(
  flow: { start: keyof N & string; nodes: N } & (InvalidTargets<N> extends never
    ? unknown
    : { invalidTargets: InvalidTargets<N> }),
): { start: keyof N & string; nodes: N } {
  return flow;
}

export async function run<I, R>(
  flow: Flow<I, R>,
  input: I,
  options: { maxSteps?: number } = {},
): Promise<Result<I, R>> {
  const { maxSteps } = options;
  if (
    maxSteps !== undefined &&
    (!Number.isSafeInteger(maxSteps) || maxSteps < 1)
  )
    throw new RangeError("maxSteps must be a positive safe integer");
  const nodes = new Map(Object.entries(flow.nodes));
  if (!nodes.has(flow.start)) throw new Error("Unknown start node");
  for (const [id, node] of nodes) {
    if (node.kind === "decision") {
      for (const next of [...node.cases.map((c) => c.next), node.default])
        if (!nodes.has(next))
          throw new Error(`Unknown target ${next} from ${id}`);
    }
  }
  const trace: Trace<I, R>[] = [];
  const decisions: DecisionTrace<I>[] = [];
  let id = flow.start;
  for (let step = 0; step < (maxSteps ?? Infinity); step++) {
    const node = nodes.get(id);
    try {
      if (!node) throw new Error(`Unknown node ${id}`);
      if (node.kind === "action") {
        const output = await node.execute(input, decisions.slice());
        trace.push({ node: id, kind: "action", input, output });
        return { status: "completed", output, trace };
      }
      const output = await node.evaluate(input, decisions.slice());
      const next = node.cases.find((c) => c.when(output))?.next ?? node.default;
      const entry: DecisionTrace<I> = {
        node: id,
        kind: "decision",
        input,
        output,
        next,
      };
      trace.push(entry);
      decisions.push(entry);
      id = next;
    } catch (error) {
      trace.push({ node: id, kind: "error", input, error });
      return { status: "failed", error, trace };
    }
  }
  return { status: "maxSteps", trace };
}

export { createDecisionClient } from "./decision-client.js";
export type { State, Question, Answers } from "./decision-client.js";
