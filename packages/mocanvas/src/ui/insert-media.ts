import type { Editor } from "@mocanvas/editor"

/** Ask for images or video and pass them through the host's file handler. */
export function insertMedia(editor: Editor): void {
  const doc = editor.getContainerDocument()
  if (!doc) return
  const input = doc.createElement("input")
  input.type = "file"
  input.multiple = true
  input.accept = "image/*,video/*"
  input.style.display = "none"
  input.addEventListener("change", () => {
    const files = Array.from(input.files ?? [])
    input.remove()
    if (files.length === 0 || editor.getIsDisposed() || editor.getIsReadonly()) return
    void editor.putExternalContent({ type: "files", files, point: editor.getViewportPageCenter() })
  })
  doc.body.appendChild(input)
  input.addEventListener("cancel", () => input.remove())
  input.click()
}
