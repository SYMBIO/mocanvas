import type { Editor } from "@mocanvas/editor"

const releaseByEditor = new WeakMap<Editor, () => void>()

export function releaseTemporaryTool(editor: Editor): void {
  releaseByEditor.get(editor)?.()
}

/** Space and Z borrow a tool until keyup, even if the pointer has left the board. */
export function holdTool(editor: Editor, tool: "hand" | "zoom", event: KeyboardEvent): void | false {
  if (!editor.root.children?.[tool] || !editor.hasTool(tool) || editor.inputs.isPointing) return false
  if (event.repeat || releaseByEditor.has(editor)) return
  const previous = editor.getCurrentToolId()
  if (previous === tool || !editor.isIn(previous + ".idle")) return false
  const view = editor.getContainerWindow() ?? window
  const release = () => {
    view.removeEventListener("keyup", onKeyUp)
    view.removeEventListener("blur", release)
    releaseByEditor.delete(editor)
    // A zoom click finishes the tool itself. A deliberate tool switch also wins.
    if (!editor.getIsDisposed() && editor.getCurrentToolId() === tool) {
      editor.setCurrentTool(editor.hasTool(previous) ? previous : "select")
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (event.code ? e.code === event.code : e.key === event.key) release()
  }
  editor.setCurrentTool(tool, { onInteractionEnd: previous })
  releaseByEditor.set(editor, release)
  view.addEventListener("keyup", onKeyUp)
  view.addEventListener("blur", release)
}
