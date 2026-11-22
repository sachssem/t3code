import { describe, expect, it } from "vite-plus/test";

import { countActiveAgents } from "./activeAgentCount.logic";

function shell(
  id: string,
  status: string | null,
  tasks: ReadonlyArray<{
    kind: Parameters<typeof countActiveAgents>[0][number]["pendingBackgroundTasks"][number]["kind"];
    taskId: string;
    childThreadId?: string;
    awaited?: true;
  }> = [],
  archivedAt: string | null = null,
  activeSubagentCount = 0,
) {
  return {
    environmentId: "env",
    id,
    archivedAt,
    runtime: status === null ? null : { status },
    pendingBackgroundTasks: tasks,
    activeSubagentCount,
  };
}

describe("countActiveAgents", () => {
  it("counts a waiting orchestrator and its subagents once each", () => {
    expect(
      countActiveAgents([
        // No live run: the orchestrator only waits on its two subagents.
        shell("parent", "idle", [
          { kind: "subagent", taskId: "a", childThreadId: "child-a" },
          { kind: "subagent", taskId: "b" },
        ]),
        // The same subagent, reported by its own thread as well.
        shell("child-a", "running"),
        shell("done", "completed"),
        shell("never-ran", null),
        shell("dev-server", "idle", [{ kind: "command", taskId: "c" }]),
        shell("awaited-command", "idle", [{ kind: "command", taskId: "d", awaited: true }]),
        shell("archived", "running", [], "2026-11-22T00:00:00.000Z"),
        // Its own run is active, so the roster is empty and only the count reports the two.
        shell("busy-parent", "running", [], null, 2),
        // Parked: the roster already lists the one the count reports.
        shell("parked", "idle", [{ kind: "subagent", taskId: "e" }], null, 1),
      ]),
    ).toBe(9);
  });
});
