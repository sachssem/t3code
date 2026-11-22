import type { OrchestrationV2ProviderTurn } from "@t3tools/contracts";

export function formatContextWindowTokens(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "0";
  }
  if (value < 1_000) {
    return `${Math.round(value)}`;
  }
  if (value < 10_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  if (value < 999_500) {
    return `${Math.round(value / 1_000)}k`;
  }
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
}

export interface ThreadTokenTotals {
  /** Tokens the thread's own agent processed, input (with cache reads and writes) plus output. */
  readonly mainTokens: number;
  /** Tokens the provider billed beyond the main agent: native subagents and compaction. */
  readonly otherTokens: number;
}

/**
 * Everything the thread's turns processed. Turns outlive /clear and compaction, so the sum covers
 * the whole chat and not only the current context.
 */
export function sumThreadTokenTotals(
  turns: ReadonlyArray<Pick<OrchestrationV2ProviderTurn, "turnTokenUsage">>,
): ThreadTokenTotals | null {
  let mainTokens = 0;
  let otherTokens = 0;
  let reported = false;
  for (const { turnTokenUsage: usage } of turns) {
    if (usage === undefined || usage.localCommand === true) continue;
    reported = true;
    mainTokens += (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
    otherTokens += (usage.otherUsage?.inputTokens ?? 0) + (usage.otherUsage?.outputTokens ?? 0);
  }
  return reported ? { mainTokens, otherTokens } : null;
}
