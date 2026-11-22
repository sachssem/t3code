import {
  backgroundWorkHoldsCompletion,
  type PendingBackgroundWorkTask,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";

interface AgentShell {
  readonly environmentId: string;
  readonly id: string;
  readonly archivedAt: string | null;
  readonly runtime: { readonly status: string } | null;
  readonly activeSubagentCount?: number | undefined;
  readonly pendingBackgroundTasks: ReadonlyArray<{
    readonly kind: PendingBackgroundWorkTask["kind"];
    readonly taskId: string;
    readonly awaited?: true | undefined;
    readonly childThreadId?: string | undefined;
  }>;
}

const ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

/**
 * Agents that are not done: threads with a live run, threads held open by background work, and
 * their running subagents. A subagent counts once, whether its own thread, its parent's waiting
 * roster or its parent's running-subagent count reports it.
 */
export function countActiveAgents(shells: ReadonlyArray<AgentShell>): number {
  const active = new Set<string>();
  let unlisted = 0;
  for (const shell of shells) {
    if (shell.archivedAt !== null) continue;
    const tasks = shell.pendingBackgroundTasks;
    if (
      (shell.runtime !== null && ACTIVE_RUN_STATUSES.has(shell.runtime.status)) ||
      backgroundWorkHoldsCompletion(tasks)
    ) {
      active.add(`${shell.environmentId}\u0000${shell.id}`);
    }
    let listed = 0;
    for (const task of tasks) {
      if (task.kind !== "subagent") continue;
      listed += 1;
      active.add(`${shell.environmentId}\u0000${task.childThreadId ?? `task:${task.taskId}`}`);
    }
    // The roster is empty while the thread's own run is active; the count covers that time.
    unlisted += Math.max(0, (shell.activeSubagentCount ?? 0) - listed);
  }
  return active.size + unlisted;
}
