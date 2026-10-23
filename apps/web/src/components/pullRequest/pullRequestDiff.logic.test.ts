import { DEFAULT_DIFF_COLLAPSE_PATH_PATTERNS } from "@t3tools/contracts";
import {
  compileDiffCollapsePatterns,
  matchesDiffCollapsePatterns,
  initialCollapsedDiffFileKeys,
} from "~/lib/diffCollapse";
import type { FileDiffMetadata } from "@pierre/diffs";
import { describe, expect, it } from "vite-plus/test";

import {
  getFileViewedRange,
  isLineInFileDiff,
  pullRequestFileFoldDefault,
} from "./pullRequestDiff.logic";

/** Only the hunk ranges matter here; the viewer fills the rest in when it renders. */
function fileWithHunks(
  hunks: ReadonlyArray<{
    deletionStart: number;
    deletionCount: number;
    additionStart: number;
    additionCount: number;
  }>,
): FileDiffMetadata {
  return { name: "src/app.ts", hunks } as unknown as FileDiffMetadata;
}

describe("isLineInFileDiff", () => {
  const file = fileWithHunks([
    { deletionStart: 10, deletionCount: 3, additionStart: 10, additionCount: 5 },
    { deletionStart: 40, deletionCount: 0, additionStart: 42, additionCount: 2 },
  ]);

  it("places a line inside a hunk, on the side that hunk counts", () => {
    expect(isLineInFileDiff(file, "right", 12)).toBe(true);
    expect(isLineInFileDiff(file, "left", 11)).toBe(true);
  });

  it("includes the first line of a hunk and excludes the one past its last", () => {
    // The boundaries are where an off-by-one would quietly move a conversation between lists.
    expect(isLineInFileDiff(file, "right", 10)).toBe(true);
    expect(isLineInFileDiff(file, "right", 14)).toBe(true);
    expect(isLineInFileDiff(file, "right", 15)).toBe(false);
    expect(isLineInFileDiff(file, "left", 9)).toBe(false);
    expect(isLineInFileDiff(file, "left", 12)).toBe(true);
    expect(isLineInFileDiff(file, "left", 13)).toBe(false);
  });
});

describe("getFileViewedRange", () => {
  const files = ["c.ts", "a.ts", "b.ts", "d.ts"].map((fileKey) => ({ fileKey }));

  it("includes both endpoints in displayed order in either direction", () => {
    expect(getFileViewedRange(files, "b.ts", "c.ts")).toEqual(files.slice(0, 3));
    expect(getFileViewedRange(files, "c.ts", "b.ts")).toEqual(files.slice(0, 3));
    expect(getFileViewedRange(files, "a.ts", "a.ts")).toEqual([files[1]]);
  });
});

describe("pullRequestFileFoldDefault", () => {
  const generatedPaths = new Set(["src/paraglide/messages/en.js"]);
  const rules = {
    generatedFiles: true,
    pathPatterns: [/\.test\.ts$/],
    generatedPaths,
  };

  it("folds tests, and leaves the rest to the saved default", () => {
    expect(pullRequestFileFoldDefault("src/a.test.ts", null, "expanded", rules)).toBe("folded");
    expect(pullRequestFileFoldDefault("src/other.ts", null, "expanded", rules)).toBe("expanded");
    expect(pullRequestFileFoldDefault("src/other.ts", null, "folded", rules)).toBe("folded");
  });

  it("leaves tests to the saved default once no pattern matches them", () => {
    const noTests = { generatedFiles: true, pathPatterns: [], generatedPaths };
    expect(pullRequestFileFoldDefault("src/a.test.ts", null, "expanded", noTests)).toBe("expanded");
  });

  it("lets the toolbar speak for every file", () => {
    expect(pullRequestFileFoldDefault("src/a.test.ts", "expanded", "folded", rules)).toBe(
      "expanded",
    );
    expect(pullRequestFileFoldDefault("src/other.ts", "folded", "expanded", rules)).toBe("folded");
  });

  it("folds generated files until the toolbar speaks, and leaves them open once that rule is off", () => {
    const path = "src/paraglide/messages/en.js";
    expect(pullRequestFileFoldDefault(path, null, "expanded", rules)).toBe("folded");
    expect(pullRequestFileFoldDefault(path, "expanded", "folded", rules)).toBe("expanded");
    const noGenerated = { ...rules, generatedPaths: new Set<string>() };
    expect(pullRequestFileFoldDefault(path, null, "expanded", noGenerated)).toBe("expanded");
  });
});

it("applies the generated preference to upstream lockfile classification too", () => {
  const rules = {
    generatedFiles: true,
    generatedPaths: new Set<string>(),
    pathPatterns: [],
  };
  expect(pullRequestFileFoldDefault("pnpm-lock.yaml", null, "expanded", rules)).toBe("folded");
  expect(
    pullRequestFileFoldDefault("pnpm-lock.yaml", null, "expanded", {
      ...rules,
      generatedFiles: false,
    }),
  ).toBe("expanded");
});

describe("diff collapse patterns", () => {
  const { matchers } = compileDiffCollapsePatterns(DEFAULT_DIFF_COLLAPSE_PATH_PATTERNS);

  it.each([
    "apps/web/src/foo.test.ts",
    "src/foo.spec.jsx",
    "src/__tests__/foo.ts",
    "src/__snapshots__/foo.ts.snap",
    "test/helpers.rb",
    "pkg/tests/fixtures/data.json",
    "server/handler_test.go",
    "spec/models/user_spec.rb",
    "tests_dir/test_api.py",
    "src/main/java/com/acme/WidgetTest.java",
    "Sources/AppTests/ParserTests.swift",
  ])("folds %s by default", (path) => {
    expect(matchesDiffCollapsePatterns(path, matchers)).toBe(true);
  });

  it.each([
    "src/testing/setup.ts",
    "src/latest.ts",
    "src/contest.go",
    "src/attestation.py",
    "src/protest/index.ts",
    "docs/testimonials.md",
    "src/Manifest.java",
  ])("leaves %s open by default", (path) => {
    expect(matchesDiffCollapsePatterns(path, matchers)).toBe(false);
  });

  it("sets aside an entry that does not compile and skips blank lines", () => {
    const compiled = compileDiffCollapsePatterns(["  ^docs/ ", "", "([unclosed"]);
    expect(compiled.invalid).toEqual(["([unclosed"]);
    expect(matchesDiffCollapsePatterns("docs/a.md", compiled.matchers)).toBe(true);
    expect(matchesDiffCollapsePatterns("src/a.ts", compiled.matchers)).toBe(false);
  });

  it("matches nothing once the list is empty", () => {
    expect(
      matchesDiffCollapsePatterns("src/a.test.ts", compileDiffCollapsePatterns([]).matchers),
    ).toBe(false);
  });
});

describe("initialCollapsedDiffFileKeys", () => {
  const files = [
    { fileKey: "k-app", path: "src/app.ts" },
    { fileKey: "k-msg", path: "src/paraglide/messages/en.js" },
    { fileKey: "k-test", path: "src/app.test.ts" },
  ];
  const pathPatterns = [/\.test\.ts$/];

  it("collapses generated and matching files unless every file starts collapsed", () => {
    const generatedPaths = new Set(["src/paraglide/messages/en.js"]);
    expect(
      initialCollapsedDiffFileKeys(files, {
        allCollapsed: false,
        generatedFiles: true,
        generatedPaths,
        pathPatterns,
      }),
    ).toEqual(new Set(["k-msg", "k-test"]));
    expect(
      initialCollapsedDiffFileKeys(files, {
        allCollapsed: true,
        generatedFiles: true,
        generatedPaths,
        pathPatterns,
      }),
    ).toEqual(new Set(["k-app", "k-msg", "k-test"]));
    expect(
      initialCollapsedDiffFileKeys(files, {
        allCollapsed: false,
        generatedFiles: true,
        generatedPaths: new Set(),
        pathPatterns: [],
      }),
    ).toEqual(new Set());
  });
});
