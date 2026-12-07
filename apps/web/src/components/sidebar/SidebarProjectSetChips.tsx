import { useState, type ReactNode } from "react";
import { useGT } from "gt-react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { projectIconColorClassName } from "../../projectIconColors";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { SidebarProjectSetChip } from "./projectSets.logic";

const CHIP_CLASS_NAME =
  "inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md border px-1 text-2xs leading-none font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

const FADE = "12px";

function rowMask(edges: { readonly start: boolean; readonly end: boolean }): string | undefined {
  if (!edges.start && !edges.end) return undefined;
  const start = edges.start ? `transparent, black ${FADE}` : "black";
  const end = edges.end ? `black calc(100% - ${FADE}), transparent` : "black";
  return `linear-gradient(to right, ${start}, ${end})`;
}

// Scrolls only the row, never the sidebar, so the list keeps its vertical position.
function revealInRow(node: HTMLButtonElement | null) {
  const row = node?.parentElement;
  if (!node || !row) return;
  const left = node.offsetLeft;
  const right = left + node.offsetWidth;
  if (left < row.scrollLeft) row.scrollLeft = left;
  else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
}

function Chip(props: {
  readonly shortcutLabel: string | null;
  readonly pressed: boolean;
  readonly className: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  const button = (
    <button
      ref={props.pressed ? revealInRow : undefined}
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(CHIP_CLASS_NAME, props.className)}
    >
      {props.children}
    </button>
  );
  if (props.shortcutLabel === null) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup side="bottom">{props.shortcutLabel}</TooltipPopup>
    </Tooltip>
  );
}

export function SidebarProjectSetChips(props: {
  readonly chips: readonly SidebarProjectSetChip[];
  readonly allActive: boolean;
  readonly allShortcutLabel: string | null;
  readonly shortcutLabelAt: (index: number) => string | null;
  readonly onSelect: (index: number | null) => void;
}) {
  const gt = useGT();
  const allLabel = gt({ context: "sidebar project group chip" })`All`;
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = (row: HTMLElement) => {
    const start = row.scrollLeft > 1;
    const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    setEdges((current) =>
      current.start === start && current.end === end ? current : { start, end },
    );
  };
  const observeRow = (row: HTMLDivElement | null) => {
    if (!row) return;
    return observeResize([row, ...row.children], () => measure(row));
  };
  const mask = rowMask(edges);
  return (
    <li className="list-none px-1.5 pt-0.5 pb-1">
      <div
        // A new chip count remounts the row so the observer watches every chip.
        key={props.chips.length}
        ref={observeRow}
        onScroll={(event) => measure(event.currentTarget)}
        style={mask === undefined ? undefined : { maskImage: mask }}
        className="relative flex gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Chip
          shortcutLabel={props.allShortcutLabel}
          pressed={props.allActive}
          onClick={() => props.onSelect(null)}
          className={
            props.allActive
              ? "border-sidebar-foreground/40 bg-sidebar-foreground/10 text-sidebar-foreground"
              : "border-sidebar-border text-sidebar-muted-foreground hover:text-sidebar-foreground"
          }
        >
          {allLabel}
        </Chip>
        {props.chips.map((chip, index) => (
          <Chip
            // oxlint-disable-next-line react/no-array-index-key -- names may repeat; shortcuts address sets by position too
            key={index}
            shortcutLabel={props.shortcutLabelAt(index)}
            pressed={chip.active}
            onClick={() => props.onSelect(index)}
            className={cn(
              projectIconColorClassName(chip.color),
              chip.active
                ? "border-current/60 bg-current/15"
                : "border-current/25 bg-current/5 hover:bg-current/10",
              !chip.active && chip.unsettledCount === 0 && "opacity-75 dark:opacity-55",
            )}
          >
            <span>{chip.name}</span>
            {chip.unsettledCount > 0 ? (
              <span className="tabular-nums opacity-80">{chip.unsettledCount}</span>
            ) : null}
          </Chip>
        ))}
      </div>
    </li>
  );
}
