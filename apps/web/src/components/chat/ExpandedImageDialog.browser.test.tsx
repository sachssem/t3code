import { useRef, useState } from "react";
import type { SnapShotSource } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import {
  ComposerPromptEditorTiptap,
  type ComposerPromptEditorHandle,
} from "../ComposerPromptEditorTiptap";
import { ComposerBanner } from "./ComposerBanner";
import { ComposerStashBadge } from "./ComposerStashBadge";
import { ComposerCommandMenuLayer } from "./ComposerCommandMenuLayer";
import { ExpandedImageDialog } from "./ExpandedImageDialog";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const snapShotSource: SnapShotSource = {
  kind: "snap-shot",
  capturedAt: "2026-01-01T00:00:00.000Z",
  appName: "Finder",
  windowTitle: "Downloads",
};

const D2_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1174 920"><rect width="1174" height="920"/></svg>';

function PreviewComposer() {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [stashOpen, setStashOpen] = useState(false);
  const editorRef = useRef<ComposerPromptEditorHandle>(null);
  const [value, setValue] = useState("one\ntwo\nthree");
  return (
    <form
      data-chat-composer-form="true"
      className="fixed inset-x-12 bottom-6 [--chat-composer-drawer-inset:1rem]"
    >
      <ComposerBanner.Dock>
        <div data-composer-stash-slot className="ml-auto">
          <ComposerStashBadge
            count={1}
            menuOpen={stashOpen}
            pulseKey={0}
            onToggleMenu={() => setStashOpen(true)}
          />
        </div>
      </ComposerBanner.Dock>
      <div ref={setAnchor} data-chat-composer-main-surface="true" className="relative rounded-2xl">
        {stashOpen && (
          <ComposerCommandMenuLayer anchor={anchor} canOverflowTop>
            <button
              data-composer-stash-drawer="true"
              type="button"
              onClick={() => setStashOpen(false)}
            >
              Close stash
            </button>
          </ComposerCommandMenuLayer>
        )}
        {value.includes("/") && (
          <ComposerCommandMenuLayer anchor={anchor}>
            <button
              type="button"
              className="h-16"
              onClick={() => setValue(value.replace("/", "selected"))}
            >
              Select command
            </button>
          </ComposerCommandMenuLayer>
        )}
        <ComposerPromptEditorTiptap
          ariaLabel="Composer"
          editorRef={editorRef}
          value={value}
          cursor={value.length}
          richTextEnabled={false}
          contextRecords={new Map()}
          skills={[]}
          disabled={false}
          placeholder=""
          onChange={setValue}
          onPaste={() => {}}
          onCommandKeyDown={() => false}
        />
      </div>
    </form>
  );
}

function ImagePreviewOpener() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open preview
      </button>
      {open && (
        <ExpandedImageDialog
          preview={{ images: [{ src: PIXEL, name: "shot.png", source: snapShotSource }], index: 0 }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

describe("ExpandedImageDialog", () => {
  it("keeps the preview open while typing in the composer", async () => {
    const sidebarClick = vi.fn();
    await using screen = await render(
      <div data-slot="sidebar-wrapper">
        <aside
          data-slot="sidebar-container"
          data-app-sidebar
          className="fixed inset-y-0 left-0 w-10"
        >
          <button type="button" onClick={sidebarClick}>
            Thread
          </button>
        </aside>
        <div className="ml-12">
          <ImagePreviewOpener />
        </div>
        <PreviewComposer />
      </div>,
      // The opener renders no links and reads no route.
      { router: false },
    );
    const composer = screen.getByRole("textbox", { name: "Composer" });
    const editor = composer.element();
    const openingHeight = editor.getBoundingClientRect().height;
    const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
    await userEvent.click(screen.getByRole("button", { name: "Open preview" }));
    const close = page.getByRole("button", { name: "Close image preview" });
    await expect.element(close).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Thread" }));
    expect(sidebarClick).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: /Open stash/ }));
    await userEvent.click(page.getByRole("button", { name: "Close stash" }));
    await expect.element(close).toBeVisible();
    await userEvent.click(composer);
    await userEvent.keyboard("/");
    const command = page.getByRole("button", { name: "Select command" });
    await expect.element(command).toBeVisible();
    const bounds = command.element().getBoundingClientRect();
    expect(
      document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
    ).toBe(command.element());
    await userEvent.click(command);
    await expect.element(command).not.toBeInTheDocument();
    await expect.element(close).toBeVisible();

    await userEvent.click(composer);
    await userEvent.keyboard("{End}{Shift>}{Enter}{Enter}{Enter}{Enter}{/Shift}typing");
    expect(editor.textContent).toContain("typing");
    expect(editor.getBoundingClientRect().height).toBeCloseTo(openingHeight + 2 * lineHeight, 0);
    expect(editor.scrollHeight).toBeGreaterThan(editor.clientHeight);
    await expect.element(close).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(close).not.toBeInTheDocument();
    await expect.element(composer).toHaveFocus();
    expect(editor.getBoundingClientRect().height).toBeGreaterThan(openingHeight + 2 * lineHeight);
  });

  it.each([
    {
      layout: "the composer is centered",
      height: 1200,
      overlay: "fixed inset-0 flex items-center",
    },
    {
      layout: "space above the composer is limited",
      height: 460,
      overlay: "fixed inset-x-0 bottom-0",
    },
  ])("uses the full viewport when $layout", async ({ height, overlay }) => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1000, height);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    await using screen = await render(
      <div data-chat-composer-overlay="true" className={overlay}>
        <form data-chat-composer-form="true" className="h-20 w-full">
          <ImagePreviewOpener />
        </form>
      </div>,
      // The opener renders no links and reads no route.
      { router: false },
    );

    await userEvent.click(screen.getByRole("button", { name: "Open preview" }));
    const close = page.getByRole("button", { name: "Close image preview" });
    await expect.element(close).toBeVisible();
    const previewViewport = close.element().closest('[data-slot="dialog-viewport"]');
    expect(previewViewport?.getBoundingClientRect().bottom).toBe(height);
  });

  it.each([
    { opener: "mouse", focusVisible: false },
    { opener: "keyboard", focusVisible: true },
  ])("returns $opener focus to the opener on close", async (c) => {
    await using screen = await render(<ImagePreviewOpener />, {
      // The opener renders no links and reads no route.
      router: false,
    });
    const opener = screen.getByRole("button", { name: "Open preview" });
    if (c.opener === "mouse") {
      await userEvent.click(opener);
    } else {
      await userEvent.keyboard("{Tab}");
      await userEvent.keyboard("{Enter}");
    }
    await expect.element(page.getByRole("button", { name: "Close image preview" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(opener).toHaveFocus();
    expect(opener.element().matches(":focus-visible")).toBe(c.focusVisible);
  });

  it.each(["/work/pipeline.svg", "/work/diagram#v2.svg", "/work/diagram?v2.svg"])(
    "fits a markdown SVG without intrinsic size to the viewer: %s",
    async (path) => {
      const src = URL.createObjectURL(new Blob([D2_SVG], { type: "image/svg+xml" }));
      using _src = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
      await using _screen = await render(
        <ExpandedImageDialog
          preview={{
            images: [
              {
                src,
                name: "Pipeline",
                actionsSource: {
                  kind: "image",
                  name: "Pipeline",
                  src,
                  reference: { kind: "file", path },
                },
              },
            ],
            index: 0,
          }}
          onClose={vi.fn()}
        />,
        // The dialog renders no links and reads no route.
        { router: false },
      );

      const viewer = page.getByRole("region", { name: "Pipeline, zoomable image" });
      const availableWidth = window.innerWidth * 0.92 - (window.innerWidth >= 640 ? 96 : 0);
      await vi.waitFor(() =>
        expect(viewer.element().getBoundingClientRect().width).toBeCloseTo(availableWidth, 0),
      );
    },
  );

  it("Escape closes a popup opened inside the dialog before the dialog", async () => {
    const onClose = vi.fn();
    await using _screen = await render(
      <ExpandedImageDialog
        preview={{ images: [{ src: PIXEL, name: "shot.png", source: snapShotSource }], index: 0 }}
        onClose={onClose}
      />,
      // The dialog renders no links and reads no route.
      { router: false },
    );

    await userEvent.click(page.getByRole("button", { name: "No accessibility data" }));
    await expect.element(page.getByText("Accessibility data")).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText("Accessibility data")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Focus returns to the popup's trigger and opens its tooltip; leave it for a plain control.
    (page.getByRole("button", { name: "Close image preview" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("scrolling pans the image while Ctrl+wheel zooms around the pointer", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1200;
    await using _screen = await render(
      <ExpandedImageDialog
        preview={{ images: [{ src: canvas.toDataURL(), name: "large.png" }], index: 0 }}
        onClose={() => {}}
      />,
      // The dialog renders no links and reads no route.
      { router: false },
    );
    const viewportLocator = page.getByRole("region", { name: "large.png, zoomable image" });
    const viewport = viewportLocator.element() as HTMLElement;
    const image = page.getByRole("img", { name: "large.png" }).element() as HTMLElement;
    await vi.waitFor(() => expect(image.style.width).not.toBe(""));
    const fitWidth = image.getBoundingClientRect().width;
    const wheels: { ctrlKey: boolean; canceled: boolean }[] = [];
    const recordWheel = (event: WheelEvent) =>
      wheels.push({ ctrlKey: event.ctrlKey, canceled: event.defaultPrevented });
    document.addEventListener("wheel", recordWheel);
    using _wheelListener = {
      [Symbol.dispose]: () => document.removeEventListener("wheel", recordWheel),
    };
    // Wheels land on the viewport's center; this is the image fraction under it.
    const pointerFraction = () => {
      const viewportBounds = viewport.getBoundingClientRect();
      const imageBounds = image.getBoundingClientRect();
      return {
        x: (viewportBounds.left + viewportBounds.width / 2 - imageBounds.left) / imageBounds.width,
        y: (viewportBounds.top + viewportBounds.height / 2 - imageBounds.top) / imageBounds.height,
      };
    };
    const ctrlWheel = async (deltaY: number) => {
      await userEvent.keyboard("{Control>}");
      await userEvent.wheel(viewportLocator, { delta: { y: deltaY } });
      await userEvent.keyboard("{/Control}");
    };

    await userEvent.wheel(viewportLocator, { delta: { y: 120 } });
    expect(wheels.at(-1)).toEqual({ ctrlKey: false, canceled: false });
    expect(image.getBoundingClientRect().width).toBe(fitWidth);

    await ctrlWheel(-100);
    expect(wheels.at(-1)).toEqual({ ctrlKey: true, canceled: true });
    const zoomedWidth = image.getBoundingClientRect().width;
    expect(zoomedWidth).toBeCloseTo(fitWidth * Math.E, 0);

    const pan = async (delta: { x: number; y: number }) => {
      const { scrollLeft, scrollTop } = viewport;
      await userEvent.wheel(viewportLocator, { delta });
      await vi.waitFor(() => {
        if (delta.x) expect(Math.sign(viewport.scrollLeft - scrollLeft)).toBe(Math.sign(delta.x));
        if (delta.y) expect(Math.sign(viewport.scrollTop - scrollTop)).toBe(Math.sign(delta.y));
      });
    };
    await pan({ x: 60, y: 0 });
    await pan({ x: 0, y: 60 });
    await pan({ x: -40, y: -40 });
    expect(wheels.filter((wheel) => !wheel.ctrlKey).every((wheel) => !wheel.canceled)).toBe(true);
    expect(image.getBoundingClientRect().width).toBe(zoomedWidth);

    const anchor = pointerFraction();
    await ctrlWheel(-50);
    expect(image.getBoundingClientRect().width).toBeGreaterThan(zoomedWidth);
    expect(pointerFraction().x).toBeCloseTo(anchor.x, 2);
    expect(pointerFraction().y).toBeCloseTo(anchor.y, 2);
  });
});
