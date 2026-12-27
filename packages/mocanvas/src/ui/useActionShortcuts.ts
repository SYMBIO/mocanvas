import { useActions, useEditor, type TLUiActionsContextType } from "@mocanvas/editor"
import { useEffect, useRef } from "react"
import { buildShortcutIndex } from "./useKeyboardShortcuts"
import { ignoreShortcut, runActionShortcut, uiKeyMap } from "./shortcut-keys"
import { useDialogs } from "./ui-dialogs"

/**
 * `{ normalized binding: actionId }` for every action that declares one.
 *
 * Bindings already owned by {@link KEYBOARD_SHORTCUTS} are skipped rather than
 * overridden: those carry behaviour an action item does not (undo coalescing,
 * clipboard fallbacks), and firing both would run the same operation twice.
 */
export function actionKeyMap(actions: TLUiActionsContextType, isReadonly: boolean): Map<string, string> {
  const owned = buildShortcutIndex()
  return uiKeyMap(actions, isReadonly, (key) => !owned.has(key))
}

/** Binds the action list's shortcuts for as long as the calling component is mounted. */
export function useActionShortcuts(): void {
  const editor = useEditor()
  const { addDialog } = useDialogs()
  const actions = useActions()
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (ignoreShortcut(editor, e)) return
      if (editor.getEditingShapeId()) return
      // Figma uses Control on both platforms for the shortcuts panel.
      if (e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey && (e.code === "Slash" || e.key === "?")) {
        e.preventDefault()
        if (!e.repeat) void import("./panel-shortcuts").then(({ KeyboardShortcutsDialogContents }) => {
          addDialog({ id: "keyboard-shortcuts", component: KeyboardShortcutsDialogContents })
        })
        return
      }
      const map = actionKeyMap(actionsRef.current, editor.getInstanceState().isReadonly)
      runActionShortcut(actionsRef.current, map, e)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [editor, addDialog])
}

/** Component form, so the hook can be mounted from inside the UI provider. */
export function ActionShortcuts() {
  useActionShortcuts()
  return null
}
