import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type {
  SidebarProjectGroupMember,
  SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { buildSidebarProjectSetChips } from "./projectSets.logic";

const environmentId = EnvironmentId.make("env");

function group(projectKey: string, projectId: string, archived = false): SidebarProjectSnapshot {
  const member: SidebarProjectGroupMember = {
    id: ProjectId.make(projectId),
    environmentId,
    title: projectKey,
    workspaceRoot: `/repos/${projectId}`,
    physicalProjectKey: `${environmentId}:/repos/${projectId}`,
    environmentLabel: null,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
  return {
    ...member,
    projectKey,
    displayName: projectKey,
    memberProjects: [member],
    memberProjectRefs: [{ environmentId, projectId: member.id }],
    groupedProjectCount: 1,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    remoteEnvironmentLabels: [],
    pinned: false,
    archived,
  };
}

type ChipThread = Parameters<typeof buildSidebarProjectSetChips>[0]["threads"][number];

function thread(id: string, projectId: string, overrides: Partial<ChipThread> = {}): ChipThread {
  return {
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    archivedAt: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: ThreadId.make(id) },
    settledOverride: null,
    environmentId,
    id: ThreadId.make(id),
    projectId: ProjectId.make(projectId),
    ...overrides,
  };
}

const groups = [group("github.com/acme/app", "app"), group("github.com/acme/api", "api")];
const now = "2026-12-07T12:00:00.000Z";

describe("buildSidebarProjectSetChips", () => {
  const build = (
    input: Partial<Parameters<typeof buildSidebarProjectSetChips>[0]> = {},
  ): ReturnType<typeof buildSidebarProjectSetChips> =>
    buildSidebarProjectSetChips({
      sets: [
        { name: "Both", projectKeys: ["github.com/acme/app", "github.com/acme/api"] },
        {
          name: "Api",
          projectKeys: ["github.com/acme/api", "github.com/acme/gone"],
          color: "rose",
        },
      ],
      groups,
      settings: { sidebarProjectGroupingMode: "repository", sidebarProjectGroupingOverrides: {} },
      canClearMissingScope: true,
      scopeKeys: [],
      threads: [],
      delegatedUnderParent: new Set(),
      now,
      ...input,
    });

  it("resolves keys like the stored filter, dropping missing and archived projects", () => {
    const [both, api] = build();
    expect(both?.scopeKeys).toEqual(["github.com/acme/app", "github.com/acme/api"]);
    expect(api?.scopeKeys).toEqual(["github.com/acme/api"]);
    expect(api?.color).toBe("rose");
    expect(both?.color).toBe("sky");

    const [, apiWhileLoading] = build({ canClearMissingScope: false });
    expect(apiWhileLoading?.scopeKeys).toEqual(["github.com/acme/api", "github.com/acme/gone"]);

    const [bothWithArchive] = build({
      groups: [group("github.com/acme/app", "app", true), groups[1]!],
    });
    expect(bothWithArchive?.scopeKeys).toEqual(["github.com/acme/api"]);
  });

  it("matches a repository key to the per-path groups of separate grouping", () => {
    const appMember = { ...group("x", "app").memberProjects[0]! };
    const withRepo = (projectId: string, workspaceRoot: string): SidebarProjectSnapshot => {
      const base = group(`${environmentId}:${workspaceRoot}`, projectId);
      const member: SidebarProjectGroupMember = {
        ...appMember,
        id: ProjectId.make(projectId),
        workspaceRoot,
        physicalProjectKey: `${environmentId}:${workspaceRoot}`,
        repositoryIdentity: {
          canonicalKey: "github.com/acme/app",
          locator: { source: "git-remote", remoteName: "origin", remoteUrl: "x" },
          rootPath: "/repos/app",
        },
      };
      return { ...base, memberProjects: [member] };
    };
    const separate = [withRepo("app", "/repos/app"), withRepo("worker", "/work/app-worker")];
    const [both] = build({ groups: separate });
    expect(both?.scopeKeys).toEqual(["env:/repos/app", "env:/work/app-worker"]);
  });

  it("marks a chip active when the scope holds exactly its projects, in any order", () => {
    const [both, api] = build({ scopeKeys: ["github.com/acme/api", "github.com/acme/app"] });
    expect(both?.active).toBe(true);
    expect(api?.active).toBe(false);
    expect(build({ scopeKeys: ["github.com/acme/api"] }).map((chip) => chip.active)).toEqual([
      false,
      true,
    ]);
    expect(build().map((chip) => chip.active)).toEqual([false, false]);
  });

  it("counts the listed threads outside Settled, snoozed ones included", () => {
    const rootThreadId = ThreadId.make("idle");
    const chips = build({
      threads: [
        thread("idle", "app"),
        thread("snoozed", "api", { snoozedUntil: "2026-12-08T08:00:00.000Z" }),
        thread("settled", "api", { settledOverride: "settled" }),
        thread("archived", "api", { archivedAt: now }),
        thread("workflow", "api", {
          lineage: {
            parentThreadId: null,
            relationshipToParent: null,
            rootThreadId: ThreadId.make("workflow"),
            workflowStep: true,
          },
        }),
        thread("subagent", "app", {
          lineage: { parentThreadId: rootThreadId, relationshipToParent: "subagent", rootThreadId },
        }),
      ],
    });
    expect(chips.map((chip) => chip.unsettledCount)).toEqual([2, 1]);
  });
});
