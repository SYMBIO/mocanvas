import { useEffect } from "react"
import { atom } from "@mocanvas/state"
import type { Editor } from "@mocanvas/editor"

import { fitFrameToContent, frameSelection, removeFrame } from "../interaction/frames"
import { insertMedia } from "./insert-media"
import { copyAs } from "./ui-clipboard"
import { copyProperties, pasteProperties, resetOpacityEntry, selectChild, selectInverse, selectParent, selectSibling, setOpacity } from "./selection-shortcuts"
import { ignoreShortcut, normalizeKbd, pressedBindings, runActionShortcut, uiKeyMap } from "./shortcut-keys"
import { holdTool, releaseTemporaryTool } from "./temporary-tools"
import { buildDefaultActionItems, buildDefaultToolItems } from "./tools-context"
import { runToolShortcut } from "./useToolShortcuts"

export { normalizeKbd, pressedBindings } from "./shortcut-keys"

/** Whether the frame-statistics chip is visible. */
export const debugStatsOpen = atom("debugStatsOpen", false)

let clipboardFallback = ""

/** The sections the shortcuts dialog groups its rows under. */
export type TLKeyboardShortcutGroup = "Edit" | "View" | "Arrange" | "Canvas"

/** One binding this hook installs. */
export interface TLKeyboardShortcut {
  /** Stable id; also what the dialog keys its rows on. */
  id: string
  /** Display text for the dialog. */
  label: string
  /** The binding, in the `"mod+shift+z"` notation {@link TldrawUiKbd} renders. */
  kbd: string
  /** Display a compact key range for numeric input. */
  displayKbd?: string
  /** Further bindings that do the same thing; not shown. */
  also?: readonly string[]
  readonlyOk?: boolean
  group: TLKeyboardShortcutGroup
  /**
   * Do the thing. Returning `false` means "not handled after all" — the event
   * keeps its default, which is what lets ⌘C fall through to the browser's own
   * copy when there is no selection to take.
   */
  run(editor: Editor, event: KeyboardEvent): void | false
}

function reorder(operation: "bringForward" | "bringToFront" | "sendBackward" | "sendToBack") {
  return (editor: Editor) => {
    const ids = editor.getSelectedShapeIds().filter((id) => !editor.isShapeOrAncestorLocked(id))
    if (!ids.length) return
    editor.markHistoryStoppingPoint(operation)
    editor[operation](ids)
  }
}

/**
 * Every shortcut the editor binds, as data.
 *
 * This list *is* the binding: the handler below dispatches through it and the
 * keyboard-shortcuts dialog renders from it, so the sheet cannot describe a
 * key the editor does not answer to, and a key added here appears in the sheet
 * without anyone remembering to write it down. The previous arrangement — a
 * switch statement here and a separate list in the dialog — is exactly the
 * shape that drifts.
 *
 * Tool switches are *not* here. They come from the UI tool list, because that
 * is the list an app's `TLUiOverrides.tools` can rewrite; `useToolShortcuts`
 * binds them and the dialog reads the same list.
 */
export const KEYBOARD_SHORTCUTS: readonly TLKeyboardShortcut[] = [
  // ---- edit ---------------------------------------------------------------
  { id: "undo", label: "Undo", kbd: "mod+z", group: "Edit", run: (editor) => void editor.undo() },
  { id: "redo", label: "Redo", kbd: "mod+shift+z", also: ["mod+y"], group: "Edit", run: (editor) => void editor.redo() },
  { id: "select-all", label: "Select all", kbd: "mod+a", readonlyOk: true, group: "Edit", run: (editor) => void editor.selectAll() },
  { id: "select-inverse", label: "Invert selection", kbd: "mod+shift+a", group: "Edit", readonlyOk: true, run: selectInverse },
  { id: "select-child", label: "Select child or edit text", kbd: "enter", group: "Edit", readonlyOk: true, run: selectChild },
  { id: "select-parent", label: "Select parent", kbd: "shift+enter", also: ["\\"], group: "Edit", readonlyOk: true, run: selectParent },
  { id: "next-sibling", label: "Next sibling", kbd: "tab", group: "Edit", readonlyOk: true, run: (editor) => selectSibling(editor, 1) },
  { id: "previous-sibling", label: "Previous sibling", kbd: "shift+tab", group: "Edit", readonlyOk: true, run: (editor) => selectSibling(editor, -1) },
  {
    id: "opacity",
    label: "Opacity (one or two digits)",
    displayKbd: "0–9",
    kbd: "0",
    also: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
    group: "Edit",
    run: setOpacity,
  },
  {
    id: "duplicate",
    label: "Duplicate",
    kbd: "mod+d",
    group: "Edit",
    run: (editor) => {
      const ids = editor.getSelectedShapeIds()
      if (ids.length === 0) return
      editor.markHistoryStoppingPoint("duplicate")
      editor.setSelectedShapes(editor.duplicateShapes(ids))
    },
  },
  { id: "copy-properties", label: "Copy properties", kbd: "mod+alt+c", readonlyOk: true, group: "Edit", run: copyProperties },
  { id: "paste-properties", label: "Paste properties", kbd: "mod+alt+v", group: "Edit", run: pasteProperties },
  {
    id: "copy-as-png",
    label: "Copy as PNG",
    kbd: "mod+shift+c",
    group: "Edit",
    readonlyOk: true,
    run: (editor, event) => {
      const ids = editor.getSelectedShapeIds()
      if (!ids.length) return false
      if (!event.repeat) void copyAs(editor, "png", ids, { scale: 2 }).catch((error) => console.warn("Could not copy PNG", error))
    },
  },
  {
    id: "insert-media",
    label: "Place image or video",
    kbd: "mod+shift+k",
    group: "Edit",
    run: (editor, event) => {
      if (!event.repeat) insertMedia(editor)
    },
  },
  {
    id: "copy",
    label: "Copy",
    kbd: "mod+c",
    readonlyOk: true,
    group: "Edit",
    run: (editor) => (writeSelectionToClipboard(editor) ? undefined : false),
  },
  {
    id: "cut",
    label: "Cut",
    kbd: "mod+x",
    group: "Edit",
    run: (editor) => {
      if (!writeSelectionToClipboard(editor)) return false
      editor.markHistoryStoppingPoint("cut")
      editor.deleteShapes(editor.getSelectedShapeIds())
      return undefined
    },
  },
  {
    id: "paste",
    label: "Paste",
    kbd: "mod+v",
    group: "Edit",
    run: (editor) => {
      const paste = (text: string) => {
        try {
          const data = JSON.parse(text) as { type?: string; shapes?: unknown[]; bindings?: unknown[] }
          if (data.type !== "application/mocanvas" || !Array.isArray(data.shapes)) return
          editor.markHistoryStoppingPoint("paste")
          editor.putContentOntoCurrentPage(data as never, { point: editor.getViewportPageCenter() })
        } catch {
          // not our content
        }
      }
      if (navigator.clipboard?.readText) navigator.clipboard.readText().then(paste, () => clipboardFallback && paste(clipboardFallback))
      else if (clipboardFallback) paste(clipboardFallback)
    },
  },

  // ---- arrange ------------------------------------------------------------
  { id: "frame-selection", label: "Frame selection", kbd: "mod+alt+g", group: "Arrange", run: frameSelection },
  {
    id: "fit-frame",
    label: "Resize frame to fit",
    kbd: "mod+alt+shift+r",
    group: "Arrange",
    run: (editor) => {
      const frame = editor.getOnlySelectedShape()
      if (!frame || frame.type !== "frame" || editor.isShapeOrAncestorLocked(frame)) return false
      fitFrameToContent(editor, frame.id, { padding: 0 })
    },
  },
  {
    id: "group",
    label: "Group",
    kbd: "mod+g",
    group: "Arrange",
    run: (editor) => {
      const ids = editor.getSelectedShapeIds()
      if (ids.length === 0) return
      editor.markHistoryStoppingPoint("group")
      editor.groupShapes(ids)
    },
  },
  {
    id: "ungroup",
    label: "Ungroup or remove frame",
    kbd: "mod+shift+g",
    also: ["mod+backspace", "mod+delete"],
    group: "Arrange",
    run: (editor) => {
      const containers = editor.getSelectedShapes().filter((s) =>
        (s.type === "frame" || s.type === "group") && !editor.isShapeOrAncestorLocked(s),
      )
      if (!containers.length) return
      const frames = containers.filter((s) => s.type === "frame").map((s) => s.id)
      const groups = containers.filter((s) => s.type === "group").map((s) => s.id)
      const children = containers.flatMap((s) => editor.getSortedChildIdsForParent(s.id))
      if (frames.length) removeFrame(editor, frames)
      else editor.markHistoryStoppingPoint("ungroup")
      if (groups.length) editor.ungroupShapes(groups)
      editor.setSelectedShapes(children)
    },
  },
  {
    id: "toggle-lock",
    label: "Lock or unlock",
    kbd: "mod+shift+l",
    group: "Arrange",
    run: (editor) => {
      editor.markHistoryStoppingPoint("lock")
      editor.toggleLock()
    },
  },
  { id: "bring-forward", label: "Bring forward", kbd: "mod+]", group: "Arrange", run: reorder("bringForward") },
  { id: "bring-to-front", label: "Bring to front", kbd: "]", also: ["mod+alt+]", "mod+shift+]"], group: "Arrange", run: reorder("bringToFront") },
  { id: "send-backward", label: "Send backward", kbd: "mod+[", group: "Arrange", run: reorder("sendBackward") },
  { id: "send-to-back", label: "Send to back", kbd: "[", also: ["mod+alt+[", "mod+shift+["], group: "Arrange", run: reorder("sendToBack") },

  // ---- view ---------------------------------------------------------------
  { id: "zoom-in", label: "Zoom in", kbd: "+", also: ["=", "shift++", "shift+=", "mod+=", "mod++", "mod+shift++", "mod+shift+="], group: "View", readonlyOk: true, run: (editor) => void editor.zoomIn() },
  { id: "zoom-out", label: "Zoom out", kbd: "-", also: ["shift+-", "mod+-", "mod+shift+-"], group: "View", readonlyOk: true, run: (editor) => void editor.zoomOut() },
  { id: "reset-zoom", label: "Reset zoom", kbd: "shift+0", also: ["mod+0"], group: "View", readonlyOk: true, run: (editor) => void editor.resetZoom() },
  { id: "zoom-to-fit", label: "Zoom to fit", kbd: "shift+1", also: ["mod+1"], group: "View", readonlyOk: true, run: (editor) => void editor.zoomToFit() },
  { id: "zoom-to-selection", label: "Zoom to selection", kbd: "shift+2", also: ["mod+2"], group: "View", readonlyOk: true, run: (editor) => void editor.zoomToSelection({ targetZoom: editor.options.zoomMax }) },
  {
    id: "toggle-grid",
    label: "Show grid",
    kbd: "shift+'", also: ["mod+'"],
    group: "View", readonlyOk: true,
    run: (editor) => void editor.updateInstanceState({ isGridMode: !editor.getInstanceState().isGridMode }),
  },
  {
    id: "toggle-focus-mode",
    label: "Focus mode",
    kbd: "mod+\\", also: ["mod+."],
    group: "View", readonlyOk: true,
    run: (editor) => void editor.updateInstanceState({ isFocusMode: !editor.getInstanceState().isFocusMode }),
  },
  {
    id: "toggle-debug-stats",
    label: "Frame statistics",
    // Not ⌥D: that belongs to Align right, which the Arrange menu advertises
    // and which is one of a coherent ⌥A/H/D/W/V/S set — breaking the set so
    // one of its members opens a developer overlay is the wrong trade. The
    // overlay takes the accelerator-plus-⌥ spelling instead.
    kbd: "mod+alt+d",
    group: "View", readonlyOk: true,
    run: () => void debugStatsOpen.set(!debugStatsOpen.get()),
  },

  // ---- canvas -------------------------------------------------------------
  { id: "pan", label: "Hold to pan", kbd: "space", group: "Canvas", readonlyOk: true, run: (editor, e) => holdTool(editor, "hand", e) },
  { id: "zoom-tool", label: "Hold to zoom", kbd: "z", group: "Canvas", readonlyOk: true, run: (editor, e) => holdTool(editor, "zoom", e) },
  {
    id: "toggle-tool-lock",
    label: "Tool lock",
    kbd: "q",
    group: "Canvas",
    run: (editor) => void editor.updateInstanceState({ isToolLocked: !editor.getInstanceState().isToolLocked }),
  },
]

/** Put the selection on the clipboard. `false` when there was nothing to put. */
function writeSelectionToClipboard(editor: Editor): boolean {
  const ids = editor.getSelectedShapeIds()
  if (ids.length === 0) return false
  const content = editor.getContentFromCurrentPage(ids)
  if (!content) return false
  const text = JSON.stringify({ type: "application/mocanvas", ...content })
  navigator.clipboard?.writeText(text).catch(() => {})
  clipboardFallback = text
  return true
}

/** Every binding in the table, indexed by its normalized form. */
export function buildShortcutIndex(shortcuts: readonly TLKeyboardShortcut[] = KEYBOARD_SHORTCUTS): Map<string, TLKeyboardShortcut> {
  const index = new Map<string, TLKeyboardShortcut>()
  for (const shortcut of shortcuts) {
    for (const binding of [shortcut.kbd, ...(shortcut.also ?? [])]) {
      const normalized = normalizeKbd(binding)
      if (!index.has(normalized)) index.set(normalized, shortcut)
    }
  }
  return index
}

export interface KeyboardShortcutOptions {
  /** Bind default tools and actions for a bare canvas. The UI binds its own override-aware lists. */
  tools?: boolean
}

export function useKeyboardShortcuts(editor: Editor | null, options: KeyboardShortcutOptions = {}): void {
  const bindTools = options.tools ?? true
  useEffect(() => {
    if (!editor) return
    const index = buildShortcutIndex()
    const tools = bindTools ? buildDefaultToolItems(editor) : null
    const actions = bindTools ? buildDefaultActionItems(editor) : null

    const onKeyDown = (e: KeyboardEvent) => {
      if (ignoreShortcut(editor, e)) return
      if (editor.getEditingShapeId()) return
      const readonly = editor.getInstanceState().isReadonly
      const bindings = pressedBindings(e)
      const shortcut = bindings.map((key) => index.get(key)).find(Boolean)
      if (shortcut?.id !== "opacity") resetOpacityEntry(editor)
      if (shortcut) {
        if (readonly && !shortcut.readonlyOk) return
        if (shortcut.run(editor, e) !== false) e.preventDefault()
        return
      }

      if (!tools || !actions || !bindings.length) return
      if (runToolShortcut(tools, readonly, e)) return
      // The select tool already owns deletion, including its undo boundary.
      const map = uiKeyMap(actions, readonly, (key) => !index.has(key) && key !== "backspace" && key !== "delete")
      runActionShortcut(actions, map, e)
    }

    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      resetOpacityEntry(editor)
      releaseTemporaryTool(editor)
    }
  }, [editor, bindTools])
}
