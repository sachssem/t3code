import { describe, expect, it } from "vite-plus/test";

import {
  countViewedFiles,
  countUnreviewedLines,
  isFileViewed,
  revertFileViewedOverlay,
  settleFileViewedOverlay,
  toFileViewedStates,
} from "./pullRequestFilesViewed.logic";
const NOTHING_PENDING: ReadonlySet<string> = new Set();
const NOTHING_ANSWERED: ReadonlySet<string> = new Set();

const states = toFileViewedStates({
  files: [
    { path: "a.ts", state: "viewed" },
    { path: "b.ts", state: "unviewed" },
    { path: "c.ts", state: "dismissed" },
  ],
  truncated: false,
});

describe("isFileViewed", () => {
  it("shows the press ahead of the host's answer", () => {
    const overlay = new Map([
      ["a.ts", false],
      ["b.ts", true],
      ["unloaded.ts", true],
    ]);
    expect(isFileViewed("b.ts", states, overlay)).toBe(true);
    expect(isFileViewed("a.ts", states, overlay)).toBe(false);
    expect(countViewedFiles(states, overlay)).toBe(2);
  });
});

describe("settleFileViewedOverlay", () => {
  it("drops a press the host has caught up on", () => {
    const settled = settleFileViewedOverlay(
      new Map([["a.ts", true]]),
      states,
      NOTHING_PENDING,
      NOTHING_ANSWERED,
    );
    expect(settled.size).toBe(0);
  });

  it("keeps a press the host cannot have heard yet", () => {
    const overlay = new Map([["a.ts", false]]);
    const settled = settleFileViewedOverlay(overlay, states, new Set(["a.ts"]), NOTHING_ANSWERED);
    expect(settled.get("a.ts")).toBe(false);
  });
});

describe("revertFileViewedOverlay", () => {
  const batch = [
    { path: "a.ts", viewed: true },
    { path: "b.ts", viewed: false },
  ];
  const both = new Set(["a.ts", "b.ts"]);

  it("puts the checkbox back to the host's answer for everything the request answers for", () => {
    const overlay = new Map([
      ["a.ts", true],
      ["b.ts", false],
    ]);
    expect(revertFileViewedOverlay(overlay, batch, both).size).toBe(0);
  });
});

describe("countUnreviewedLines", () => {
  const NO_OVERLAY = new Map<string, boolean>();
  const result = {
    files: [
      { path: "a.ts", state: "viewed" as const, additions: 10, deletions: 1 },
      { path: "b.ts", state: "unviewed" as const, additions: 5, deletions: 2 },
      { path: "c.ts", state: "dismissed" as const, additions: 3, deletions: 4 },
    ],
    truncated: false,
  };

  it("counts unviewed files and files pushed to since they were cleared", () => {
    expect(countUnreviewedLines(result, NO_OVERLAY)).toEqual({ additions: 8, deletions: 6 });
  });

  it("follows the reader's presses ahead of the host", () => {
    const overlay = new Map([
      ["a.ts", false],
      ["b.ts", true],
    ]);
    expect(countUnreviewedLines(result, overlay)).toEqual({ additions: 13, deletions: 5 });
  });

  it("reaches zero once every file is cleared", () => {
    const overlay = new Map([
      ["b.ts", true],
      ["c.ts", true],
    ]);
    expect(countUnreviewedLines(result, overlay)).toEqual({ additions: 0, deletions: 0 });
  });

  it("says nothing when the host carries no counts or did not list every file", () => {
    expect(countUnreviewedLines(null, NO_OVERLAY)).toBeNull();
    expect(countUnreviewedLines({ ...result, truncated: true }, NO_OVERLAY)).toBeNull();
    expect(
      countUnreviewedLines(
        { files: [{ path: "a.ts", state: "unviewed" }], truncated: false },
        NO_OVERLAY,
      ),
    ).toBeNull();
  });
});
