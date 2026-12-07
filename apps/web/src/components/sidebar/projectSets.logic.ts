import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import {
  filterVisibleThreadListThreads,
  type VisibleThreadListThread,
} from "@t3tools/client-runtime/state/thread-list";
import {
  effectiveSnoozed,
  type ThreadSnoozeShell,
} from "@t3tools/client-runtime/state/thread-settled";
import {
  repositoryGroupingKeyOf,
  type ProjectIconColor,
  type SidebarProjectSet,
} from "@t3tools/contracts";

import {
  resolveSidebarProjectScopeKeys,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";

const FALLBACK_SET_COLORS: ReadonlyArray<ProjectIconColor> = [
  "sky",
  "emerald",
  "orange",
  "violet",
  "pink",
  "lime",
  "amber",
  "cyan",
  "rose",
];

type ChipThread = VisibleThreadListThread &
  ThreadSnoozeShell &
  Pick<EnvironmentThreadShell, "settledOverride">;

export interface SidebarProjectSetChip {
  readonly name: string;
  readonly color: ProjectIconColor;
  readonly scopeKeys: readonly string[];
  readonly active: boolean;
  /** Listed threads outside Settled, snoozed ones included. */
  readonly unsettledCount: number;
}

function projectSetScopeKeysEqual(
  scopeKeys: readonly string[],
  setKeys: readonly string[],
): boolean {
  if (setKeys.length === 0 || scopeKeys.length !== setKeys.length) return false;
  const scope = new Set(scopeKeys);
  return setKeys.every((key) => scope.has(key));
}

/**
 * A set key names a repository or a project path, and matches every sidebar group holding
 * such a project, so a set survives switching between repository and separate grouping.
 */
function resolveProjectSetScopeKeys(input: {
  readonly groups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly keys: ReadonlyArray<string>;
  readonly settings: ProjectGroupingSettings;
  readonly canClearMissingScope: boolean;
}): string[] {
  const resolved = input.keys.flatMap((key) => {
    const matches = input.groups
      .filter(
        (group) =>
          group.projectKey === key ||
          group.memberProjects.some(
            (member) =>
              member.physicalProjectKey === key ||
              (member.repositoryIdentity != null &&
                repositoryGroupingKeyOf(member.repositoryIdentity) === key),
          ),
      )
      .map((group) => group.projectKey);
    return matches.length > 0 ? matches : resolveSidebarProjectScopeKeys({ ...input, keys: [key] });
  });
  return [...new Set(resolved)];
}

/** One chip per set, in settings order. */
export function buildSidebarProjectSetChips(input: {
  readonly sets: ReadonlyArray<SidebarProjectSet>;
  readonly groups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly settings: ProjectGroupingSettings;
  readonly canClearMissingScope: boolean;
  readonly scopeKeys: readonly string[];
  readonly threads: ReadonlyArray<ChipThread>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly now?: string;
}): SidebarProjectSetChip[] {
  if (input.sets.length === 0) return [];
  const now = input.now ?? new Date().toISOString();
  const unsettledByProject = new Map<string, number>();
  const listed = filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  });
  for (const thread of listed) {
    if (thread.settledOverride === "settled" && !effectiveSnoozed(thread, { now })) continue;
    const projectKey = `${thread.environmentId}:${thread.projectId}`;
    unsettledByProject.set(projectKey, (unsettledByProject.get(projectKey) ?? 0) + 1);
  }
  const archivedKeys = new Set(
    input.groups.filter((group) => group.archived).map((group) => group.projectKey),
  );
  return input.sets.map((set, index) => {
    const scopeKeys = resolveProjectSetScopeKeys({
      groups: input.groups,
      keys: set.projectKeys,
      settings: input.settings,
      canClearMissingScope: input.canClearMissingScope,
    }).filter((key) => !archivedKeys.has(key));
    let unsettledCount = 0;
    for (const group of input.groups) {
      if (!scopeKeys.includes(group.projectKey)) continue;
      for (const ref of group.memberProjectRefs) {
        unsettledCount += unsettledByProject.get(`${ref.environmentId}:${ref.projectId}`) ?? 0;
      }
    }
    return {
      name: set.name,
      color: set.color ?? FALLBACK_SET_COLORS[index % FALLBACK_SET_COLORS.length]!,
      scopeKeys,
      active: projectSetScopeKeysEqual(input.scopeKeys, scopeKeys),
      unsettledCount,
    };
  });
}
