import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { useGT } from "gt-react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ImageIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  TextIcon,
  XIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import type { ExpandedImageItem, ExpandedImagePreview } from "./ExpandedImagePreview";
import { resolveExternalWebLinkHost } from "./externalLinkContextMenu";
import { useAssetUrlRefresh, useAssetUrlState } from "../../assets/assetUrls";
import { useStableCallback } from "../../hooks/useStableCallback";
import { OpenMediaLink } from "../media/OpenMediaLink";
import { MediaActions, type MediaActionSource, useMediaActions } from "../media/MediaActions";
import type { AttachPreviewFile } from "../media/mediaContent";
import { MediaVideoPlayer } from "../media/MediaVideoPlayer";
import { isContextMenuOpen } from "../../contextMenuFallback";
import {
  SnapShotAccessibilityData,
  SnapShotCopyButton,
  SnapShotContentsButton,
  snapShotAccessibilityDetails,
} from "./SnapShotAttachmentDetails";
import { ZoomableImage, type ZoomableImageHandle } from "./ZoomableImage";
import {
  type EditedImage,
  ImageAnnotationOverlay,
  type ImageAnnotationStatus,
} from "./ImageAnnotationOverlay";
import { composerFloatingLayerProps } from "./composerEventScope";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { expandedImageKey } from "./ExpandedImagePreview";
import { registerThreadOverlay } from "./threadOverlayRetention";
import { observeResize } from "~/lib/observeResize";
import { mediaReferenceFileName } from "@t3tools/client-runtime/media-reference";
import { mediaMimeType, mediaMimeTypeFromExtension } from "@t3tools/shared/mediaPreview";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

interface ExpandedImageDialogProps {
  preview: ExpandedImagePreview;
  onClose: () => void;
  onAttachFile?: AttachPreviewFile | undefined;
}

function AttachPreviewFileButton(props: {
  readonly source: MediaActionSource;
  readonly disabled: boolean;
  readonly onAttach: AttachPreviewFile;
}) {
  const gt = useGT();
  const { readAttachmentFile, canReadMedia } = useMediaActions(props.source);
  const [attaching, setAttaching] = useState(false);
  const disabled = props.disabled || !canReadMedia || attaching;
  const label = gt`Add to chat`;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          aria-label={label}
          aria-disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setAttaching(true);
            void props.onAttach(readAttachmentFile).finally(() => setAttaching(false));
          }}
          size="icon-micro"
          variant="overlay"
        />
      }
      label={label}
    >
      <MessageSquarePlusIcon className="size-3" aria-hidden="true" />
    </SharedTooltipTrigger>
  );
}

const EXPANDED_MEDIA_STATE_CLASS_NAME =
  "flex aspect-auto h-48 min-h-0 w-[min(var(--media-width),32rem)] flex-col items-center justify-center gap-3 rounded-lg border border-border/70 bg-black p-6 text-center text-sm text-white shadow-2xl";

function ExpandedMediaFailure({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className={EXPANDED_MEDIA_STATE_CLASS_NAME}>
      {children}
    </div>
  );
}

function itemMimeType(item: ExpandedImageItem): string | undefined {
  if (item.mimeType) return item.mimeType;
  const reference = item.actionsSource?.reference;
  const fileName = reference && mediaReferenceFileName(reference);
  if (fileName) {
    return mediaMimeTypeFromExtension(fileName.slice(fileName.lastIndexOf("."))) ?? undefined;
  }
  return mediaMimeType(item.src ?? "") ?? undefined;
}

function ExpandedVideo({ item }: { readonly item: ExpandedImageItem }) {
  const asset = item.actionsSource?.asset;
  const assetUrl = useAssetUrlState(asset?.environmentId ?? null, asset?.resource ?? null);
  const refreshAssetUrl = useAssetUrlRefresh(asset?.environmentId ?? null, asset?.resource ?? null);
  const src = asset
    ? assetUrl._tag === "Success"
      ? assetUrl.url + (item.srcFragment ?? "")
      : null
    : item.src;
  return (
    <MediaVideoPlayer
      src={src}
      label={item.name}
      sourceFailed={assetUrl._tag === "Failure"}
      originalUrl={item.originalUrl}
      preload="metadata"
      autoPlay={item.autoPlay ?? true}
      className="block max-h-[var(--media-height)] max-w-[var(--media-width)] text-center"
      videoClassName="aspect-auto max-h-[var(--media-height)] w-auto max-w-[var(--media-width)] rounded-lg border border-border/70 shadow-2xl"
      stateClassName={EXPANDED_MEDIA_STATE_CLASS_NAME}
      onRetry={asset ? refreshAssetUrl : undefined}
    />
  );
}

const COMPOSER_FORM_SELECTOR = '[data-chat-composer-form="true"]';
const STASH_SLOT = "[data-composer-stash-slot]";
const SIDEBAR = '[data-app-sidebar][data-slot="sidebar-container"]';
const COMPOSER_INTERACTION_SELECTOR = `${COMPOSER_FORM_SELECTOR},${STASH_SLOT},[data-chat-composer-floating-layer="true"],[data-composer-drawer-layer="true"]`;
const MIN_IMAGE_HEIGHT = 320;
const VIEWER_VERTICAL_PADDING = 160;

function roundedCutout(rect: DOMRect, radius: number, bottom = rect.bottom, roundBottom = true) {
  const { left, right, top } = rect;
  const r = Math.min(radius, rect.width / 2, (bottom - top) / (roundBottom ? 2 : 1));
  const b = roundBottom ? r : 0;
  return [
    `M${left + r} ${top} H${right - r} a${r} ${r} 0 0 1 ${r} ${r}`,
    `V${bottom - b} a${b} ${b} 0 0 1 ${-b} ${b}`,
    `H${left + b} a${b} ${b} 0 0 1 ${-b} ${-b}`,
    `V${top + r} a${r} ${r} 0 0 1 ${r} ${-r} Z`,
  ].join(" ");
}

function readComposerCutout(form: HTMLElement) {
  const surface = form.querySelector("[data-chat-composer-main-surface]") ?? form;
  const rect = surface.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const badge = form.querySelector("[data-composer-shoulder-tab]");
  const badgeRect = badge?.getBoundingClientRect();
  const top = badgeRect?.height ? Math.min(badgeRect.top, rect.top) : rect.top;

  const sidebar = form.closest('[data-slot="sidebar-wrapper"]')?.querySelector(SIDEBAR);
  const left = Math.max(0, sidebar?.getBoundingClientRect().right ?? 0);
  let path = `M${left} 0 H${window.innerWidth} V${window.innerHeight} H${left} Z `;
  path += roundedCutout(rect, parseFloat(getComputedStyle(surface).borderTopLeftRadius));
  if (badge && badgeRect && top < rect.top) {
    // The badge paints its corners on ::before and tucks its square bottom under the composer.
    // Stop at their seam so the overlapping parts do not cancel under evenodd.
    const radius = parseFloat(getComputedStyle(badge, "::before").borderTopLeftRadius);
    path += roundedCutout(badgeRect, radius, Math.min(badgeRect.bottom, rect.top), false);
  }
  return { clipPath: `path(evenodd, "${path}")`, left, inset: window.innerHeight - top };
}

function useComposerCutout(composerFocusRef: { current: HTMLElement | null }) {
  const [opening] = useState(() => {
    for (const form of document.querySelectorAll<HTMLElement>(COMPOSER_FORM_SELECTOR)) {
      if (!form.getClientRects().length) continue;
      if (form.closest("[data-chat-composer-centered]")) continue;
      const cutout = readComposerCutout(form);
      if (!cutout) continue;
      const availableHeight = window.innerHeight - cutout.inset;
      if (availableHeight - VIEWER_VERTICAL_PADDING < MIN_IMAGE_HEIGHT) continue;
      const editor = form.querySelector(".composer-tiptap");
      return { form, cutout, editorHeight: editor?.getBoundingClientRect().height };
    }
    return null;
  });
  const [cutout, setCutout] = useState(opening?.cutout ?? null);
  const free = cutout !== null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the editor's opening height bounds its growth while the preview leaves it accessible
  useLayoutEffect(() => {
    if (!free || !opening) return;
    const { style } = opening.form;
    if (opening.editorHeight !== undefined) {
      style.setProperty("--preview-editor-max-height", `calc(${opening.editorHeight}px + 2lh)`);
    }
    document.body.setAttribute("data-preview-composer-free", "");
    return () => {
      document.body.removeAttribute("data-preview-composer-free");
      style.removeProperty("--preview-editor-max-height");
    };
  }, [free, opening]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follow the live composer and stash geometry and remember where the user typed
  useLayoutEffect(() => {
    if (!opening) return;
    const { form } = opening;
    const update = () => {
      const next = readComposerCutout(form);
      setCutout((current) => (current?.clipPath === next?.clipPath ? current : next));
    };
    const stopObserving = observeResize(
      [form, form.closest(".chat-composer-lane"), form.querySelector(STASH_SLOT)].filter(
        (element): element is Element => element !== null,
      ),
      update,
    );
    const trackFocus = (event: FocusEvent) => {
      const target = event.target;
      composerFocusRef.current =
        target instanceof HTMLElement && form.contains(target) ? target : null;
    };
    window.addEventListener("resize", update);
    document.addEventListener("focusin", trackFocus);
    return () => {
      stopObserving();
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", trackFocus);
    };
  }, [opening, composerFocusRef]);
  // Base UI expects modal to stay fixed while the dialog is mounted.
  return { cutout, modal: opening === null };
}

export const ExpandedImageDialog = memo(function ExpandedImageDialog({
  preview,
  onClose,
  onAttachFile,
}: ExpandedImageDialogProps) {
  const gt = useGT();
  const [imageOffset, setImageOffset] = useState(0);
  const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);
  const [accessibilityDetailsSrc, setAccessibilityDetailsSrc] = useState<string | null>(null);
  const zoomableImageRef = useRef<ZoomableImageHandle>(null);
  // Drawing happens in place over the current image, so the preview around it never moves.
  const [editing, setEditing] = useState(false);
  const [editStatus, setEditStatus] = useState<ImageAnnotationStatus>({
    dirty: false,
    saving: false,
  });
  // A saved edit replaces the draft's bytes; show them here without reopening the preview.
  const [editedImages, setEditedImages] = useState<Readonly<Record<number, EditedImage>>>({});
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const composerFocusRef = useRef<HTMLElement | null>(null);
  const [returnFocus] = useState(() => {
    const target = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return { target, focusVisible: target?.matches(":focus-visible") ?? false };
  });
  // The host unmounts the dialog outright, so Base UI never runs finalFocus. Without
  // this, focus stays on the removed dialog, and the composer that owned the opener
  // reads that as a blur and rests. Preserve mouse focus when Escape closes it.
  const close = useStableCallback(() => {
    flushSync(onClose);
    // Typing under the image moved focus into the composer; it goes back there, since the
    // closing click on the backdrop has already blurred it.
    const typedIn = composerFocusRef.current;
    if (typedIn?.isConnected) {
      typedIn.focus({ preventScroll: true });
      return;
    }
    const { target, focusVisible } = returnFocus;
    if (target?.isConnected) target.focus({ preventScroll: true, focusVisible });
  });
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  // Only a press that starts and ends on the empty area closes; a drag across it does not.
  const emptyAreaPressRef = useRef(false);
  const { cutout, modal } = useComposerCutout(composerFocusRef);
  const imageCount = preview.images.length;
  const index =
    imageCount > 0 ? (((preview.index + imageOffset) % imageCount) + imageCount) % imageCount : 0;
  const previewItem = preview.images[index];
  const editedImage = editedImages[index];
  const item =
    previewItem && editedImage
      ? {
          ...previewItem,
          src: editedImage.src,
          name: editedImage.file.name,
          mimeType: editedImage.file.type,
          ...(previewItem.edit
            ? {
                edit: {
                  ...previewItem.edit,
                  file: editedImage.file,
                  name: editedImage.file.name,
                  mimeType: editedImage.file.type,
                },
              }
            : {}),
        }
      : previewItem;
  const source: MediaActionSource = item?.actionsSource ?? {
    kind: item?.type === "video" ? "video" : "image",
    name: item?.name ?? gt`Media`,
    src: item?.src ?? null,
  };
  const openFile = source.onOpenFile;
  const actionsSource: MediaActionSource = openFile
    ? {
        ...source,
        onOpenFile: () => {
          openFile();
          close();
        },
      }
    : source;

  const exitEdit = () => {
    // Commit saving: false before focusing so the draw button is enabled in the DOM.
    flushSync(() => {
      setEditing(false);
      setEditStatus({ dirty: false, saving: false });
    });
    editButtonRef.current?.focus({ preventScroll: true });
  };
  const cancelEdit = () => {
    if (!editStatus.saving) exitEdit();
  };

  const navigateImage = (direction: -1 | 1) => {
    if (editing) {
      if (editStatus.dirty) return;
      exitEdit();
    }
    setImageOffset((current) => current + direction);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isContextMenuOpen() || event.target instanceof HTMLVideoElement)
      return;
    if (!editing && zoomableImageRef.current?.pan(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (preview.images.length <= 1) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      navigateImage(-1);
      return;
    }
    if (event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    navigateImage(1);
  };

  if (!item) return null;
  const isVideo = item.type === "video";
  const editTarget = editing && !isVideo ? item.edit : undefined;
  const openOriginalLink =
    item.originalUrl && resolveExternalWebLinkHost(item.originalUrl) !== null ? (
      <OpenMediaLink originalUrl={item.originalUrl} />
    ) : null;
  const accessibilityDetails = item.source ? snapShotAccessibilityDetails(item.source) : undefined;
  const showingAccessibilityDetails =
    Boolean(accessibilityDetails) && accessibilityDetailsSrc === item.src;
  const contentsLabel = showingAccessibilityDetails
    ? gt`Show screenshot`
    : accessibilityDetails?.format === "json"
      ? gt`Show accessibility JSON`
      : gt`Show extracted text`;

  return (
    <Dialog
      open
      modal={modal}
      onOpenChange={(open, eventDetails) => {
        if (open) return;
        if (
          cutout &&
          eventDetails.reason !== "escape-key" &&
          eventDetails.event.target instanceof Element &&
          (eventDetails.event.target.closest(COMPOSER_INTERACTION_SELECTOR) ||
            (cutout.left > 0 && eventDetails.event.target.closest(SIDEBAR)))
        ) {
          eventDetails.cancel();
          return;
        }
        // Escape belongs to an open context menu first.
        if (eventDetails.reason === "escape-key" && isContextMenuOpen()) {
          eventDetails.cancel();
          return;
        }
        // While drawing, Escape cancels the drawing and nothing else closes the preview.
        if (editing) {
          eventDetails.cancel();
          if (eventDetails.reason === "escape-key") cancelEdit();
          return;
        }
        close();
      }}
    >
      <DialogPopup
        {...composerFloatingLayerProps}
        variant="media"
        mediaControlsPlacement="inside"
        showCloseButton={false}
        bottomStickOnMobile={false}
        backdropStyle={
          cutout ? { clipPath: cutout.clipPath, transitionProperty: "opacity" } : undefined
        }
        viewportStyle={
          cutout
            ? ({
                left: cutout.left,
                bottom: cutout.inset,
                "--media-left-inset": `${cutout.left}px`,
                "--media-bottom-inset": `${cutout.inset}px`,
              } as CSSProperties)
            : undefined
        }
        className="row-start-1 h-full max-h-[92vh] w-(--preview-width) max-w-(--preview-width) items-center justify-center overflow-visible [--preview-width:calc((100vw-var(--media-left-inset,0px))*0.92)] [--media-width:var(--preview-width)] [--media-height:min(calc((100vh-var(--native-titlebar-height,0px)-var(--media-bottom-inset,0px))*0.86),calc(100vh-var(--native-titlebar-height,0px)-var(--media-bottom-inset,0px)-160px))] sm:[--media-width:calc(var(--preview-width)-96px)]"
        onKeyDown={onKeyDown}
        initialFocus={closeButtonRef}
        finalFocus={() => returnFocus.target}
        onPointerDown={(event) => {
          emptyAreaPressRef.current = event.target === event.currentTarget;
        }}
        // A press released on the image still clicks the popup, their common ancestor.
        onPointerUp={(event) => {
          if (event.target !== event.currentTarget) emptyAreaPressRef.current = false;
        }}
        onClick={(event) => {
          if (emptyAreaPressRef.current && event.target === event.currentTarget && !editing)
            close();
          emptyAreaPressRef.current = false;
        }}
      >
        <DialogTitle className="sr-only">
          {isVideo ? gt`Expanded video preview` : gt`Expanded image preview`}
        </DialogTitle>
        <Button
          type="button"
          ref={closeButtonRef}
          size="icon"
          variant="media-close"
          className="absolute end-0 top-0 z-20 max-[8rem]:end-auto max-[8rem]:left-1/2 max-[8rem]:-translate-x-1/2"
          onClick={editing ? cancelEdit : close}
          aria-label={
            editing
              ? gt`Cancel drawing`
              : isVideo
                ? gt`Close video preview`
                : gt`Close image preview`
          }
        >
          <XIcon aria-hidden="true" />
        </Button>
        {preview.images.length > 1 && (
          <Button
            type="button"
            size="icon"
            variant="media-navigation"
            className="left-0 top-auto bottom-0 translate-y-0 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
            aria-label={gt`Previous media`}
            disabled={editing && editStatus.dirty}
            onClick={() => navigateImage(-1)}
          >
            <ChevronLeftIcon className="size-5" />
          </Button>
        )}
        <MediaActions source={actionsSource} showTooltip={false}>
          <div className="relative isolate z-10 flex max-h-full max-w-[var(--media-width)] flex-col items-center">
            {item.type === "video" ? (
              <ExpandedVideo key={index} item={item} />
            ) : showingAccessibilityDetails ? (
              accessibilityDetails ? (
                <SnapShotAccessibilityData
                  details={accessibilityDetails}
                  className="h-[min(var(--media-height),40rem)] w-[min(var(--media-width),42rem)] transition-opacity duration-140 ease-out starting:opacity-0 rounded-lg border border-border/70 bg-background p-4 text-xs leading-5 shadow-2xl motion-reduce:transition-none"
                />
              ) : null
            ) : item.src === null || failedImageSrc === item.src ? (
              <ExpandedMediaFailure>
                <p>
                  {openOriginalLink
                    ? gt`This image could not be loaded.`
                    : gt`Image unavailable. The file may have been moved or deleted.`}
                </p>
                {openOriginalLink}
              </ExpandedMediaFailure>
            ) : (
              <ZoomableImage
                ref={zoomableImageRef}
                key={`${index}:${item.src}`}
                src={item.src}
                name={item.name}
                mimeType={itemMimeType(item)}
                onError={() => setFailedImageSrc(item.src)}
                overlay={
                  editTarget ? (
                    <ImageAnnotationOverlay
                      target={editTarget}
                      onStatusChange={setEditStatus}
                      onSaved={(edited) => {
                        setEditedImages((current) => ({ ...current, [index]: edited }));
                        exitEdit();
                      }}
                      onExit={exitEdit}
                    />
                  ) : undefined
                }
                bottomInset={cutout?.inset ?? 0}
                leftInset={cutout?.left ?? 0}
              />
            )}
            <div className="mt-2 flex max-w-[var(--media-width)] items-center justify-center gap-1.5 text-xs text-white/80 max-sm:px-10">
              <span className="truncate" aria-live="polite" aria-atomic="true">
                {item.name}
                {preview.images.length > 1 ? ` (${index + 1}/${preview.images.length})` : ""}
              </span>
              {accessibilityDetails && item.source ? (
                <SharedTooltipTrigger
                  render={
                    <Button
                      aria-label={contentsLabel}
                      aria-pressed={showingAccessibilityDetails}
                      disabled={editing}
                      onClick={() =>
                        setAccessibilityDetailsSrc(showingAccessibilityDetails ? null : item.src)
                      }
                      size="icon-micro"
                      variant="overlay"
                    />
                  }
                  label={contentsLabel}
                >
                  {showingAccessibilityDetails ? (
                    <ImageIcon className="size-3" aria-hidden="true" />
                  ) : (
                    <TextIcon className="size-3" aria-hidden="true" />
                  )}
                </SharedTooltipTrigger>
              ) : item.source ? (
                <SnapShotContentsButton source={item.source} side="top" />
              ) : null}
              {item.edit && !isVideo ? (
                <SharedTooltipTrigger
                  render={
                    <Button
                      ref={editButtonRef}
                      aria-label={gt`Draw on image`}
                      aria-pressed={editing}
                      disabled={showingAccessibilityDetails || editStatus.saving}
                      onClick={() => (editing ? cancelEdit() : setEditing(true))}
                      size="icon-micro"
                      variant={editing ? "default" : "overlay"}
                    />
                  }
                  label={gt`Draw on image`}
                >
                  <PencilIcon className="size-3" aria-hidden="true" />
                </SharedTooltipTrigger>
              ) : null}
              {onAttachFile ? (
                <AttachPreviewFileButton
                  source={actionsSource}
                  disabled={
                    (item.src === null && actionsSource.asset === undefined) ||
                    (!isVideo && failedImageSrc === item.src) ||
                    editing
                  }
                  onAttach={onAttachFile}
                />
              ) : null}
              {item.onCopySnapshot && (
                <div className="-my-1.5">
                  <SnapShotCopyButton onCopy={item.onCopySnapshot} />
                </div>
              )}
            </div>
          </div>
        </MediaActions>
        {preview.images.length > 1 && (
          <Button
            type="button"
            size="icon"
            variant="media-navigation"
            className="right-0 top-auto bottom-0 translate-y-0 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
            aria-label={gt`Next media`}
            disabled={editing && editStatus.dirty}
            onClick={() => navigateImage(1)}
          >
            <ChevronRightIcon className="size-5" />
          </Button>
        )}
      </DialogPopup>
    </Dialog>
  );
});

// Keep preview state outside ChatView to isolate dialog renders.
type ExpandedImagePreviewState = {
  readonly threadKey: string;
  readonly preview: ExpandedImagePreview;
  readonly fromTimeline: boolean;
} | null;

const expandedImagePreviewAtom = Atom.make<ExpandedImagePreviewState>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("chat:expanded-image-preview"),
);

function ownedSrc(state: ExpandedImagePreviewState): string | null {
  const item = state?.preview.images[state.preview.index];
  return item?.ownsSrc === true ? item.src : null;
}

// The preview owns a blob URL made for it, so whatever replaces it releases that URL.
function setExpandedImagePreview(next: ExpandedImagePreviewState): void {
  const previous = ownedSrc(appAtomRegistry.get(expandedImagePreviewAtom));
  appAtomRegistry.set(expandedImagePreviewAtom, next);
  if (previous !== null && previous !== ownedSrc(next)) URL.revokeObjectURL(previous);
}

export function openExpandedImagePreview(
  threadKey: string,
  preview: ExpandedImagePreview,
  fromTimeline = false,
): void {
  setExpandedImagePreview({ threadKey, preview, fromTimeline });
}

function closeExpandedImagePreview(): void {
  setExpandedImagePreview(null);
}

// Leaving the thread's route (or the chat view) drops its preview.
registerThreadOverlay((threadKey) => {
  const current = appAtomRegistry.get(expandedImagePreviewAtom);
  if (current !== null && current.threadKey !== threadKey) closeExpandedImagePreview();
});

export function ExpandedImageDialogHost({
  threadKey,
  onAttachFile,
}: {
  readonly threadKey: string;
  readonly onAttachFile?: AttachPreviewFile | undefined;
}) {
  const state = useAtomValue(expandedImagePreviewAtom);
  if (state?.threadKey !== threadKey) return null;
  const { preview, fromTimeline } = state;
  return (
    <ExpandedImageDialog
      key={expandedImageKey(preview)}
      preview={preview}
      onClose={closeExpandedImagePreview}
      onAttachFile={fromTimeline ? onAttachFile : undefined}
    />
  );
}
