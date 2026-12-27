import { useEditor, useTools, type TLUiToolsContextType } from "@mocanvas/editor"
import { useEffect, useRef } from "react"
import { ignoreShortcut, pressedBindings, uiKeyMap } from "./shortcut-keys"

/** Tools can use plain keys and Shift+letter. Accelerator and Alt bindings are actions. */
export function toolKeyMap(tools: TLUiToolsContextType, isReadonly: boolean): Map<string, string> {
  return uiKeyMap(tools, isReadonly, (key) => !key.includes("+") || /^shift\+[a-z]$/.test(key))
}

export function runToolShortcut(tools: TLUiToolsContextType, readonly: boolean, e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false
  const map = toolKeyMap(tools, readonly)
  const bindings = pressedBindings(e)
  // A symbol such as "?" can require Shift even when authored as a plain key.
  if (e.shiftKey && e.key.length === 1 && !/[a-z0-9]/i.test(e.key)) bindings.push(e.key)
  for (const binding of bindings) {
    const id = map.get(binding)
    const tool = id && tools[id]
    if (!tool) continue
    e.preventDefault()
    tool.onSelect("kbd")
    return true
  }
  return false
}

/** Use the live list so a host can rebind or remove a tool through overrides.tools. */
export function useToolShortcuts(): void {
  const editor = useEditor()
  const tools = useTools()
  const toolsRef = useRef(tools)
  toolsRef.current = tools

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (ignoreShortcut(editor, e)) return
      if (editor.getEditingShapeId()) return
      runToolShortcut(toolsRef.current, editor.getInstanceState().isReadonly, e)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [editor])
}

/** Component form, so the hook can be mounted from inside the UI provider. */
export function ToolShortcuts() {
  useToolShortcuts()
  return null
}
