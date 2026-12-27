import type { Editor, TLUiActionsContextType, TLUiToolsContextType } from "@mocanvas/editor"

import { isApplePlatform } from "./ui-kbd"

/** A key being composed, typed into a label or used by a control belongs there. */
export function ignoreShortcut(editor: Editor, e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.isComposing || (e.ctrlKey && !isApplePlatform() && e.getModifierState("AltGraph")) || editor.isEventHandled?.(e)) return true
  if (editor.user?.getAreKeyboardShortcutsEnabled?.() === false) return true
  const target = e.target
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  if (target.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="dialog"],[role="menu"]')) return true
  // Keep Tab, Enter and Space available for keyboard navigation of the UI.
  if (target.closest('button,a[href],[role="button"],[role="slider"],[role="toolbar"]')) {
    if (["Tab", "Enter", " "].includes(e.key)) return true
  }
  const doc = editor.getContainerDocument?.()
  if (!doc || target === doc.body || target === doc.documentElement) return false
  return !editor.getContainer().contains(target)
}

/**
 * The names a key press can be looked up under.
 *
 * Both `key` and the physical `code` are offered, because on macOS a key held
 * with Alt reports the character it *produces* — ⌥D is `"∂"` — and a binding
 * written as `alt+d` would never match it.
 */
function pressedKeyNames(event: KeyboardEvent): string[] {
  const names: string[] = []
  const key = event.key === " " ? "space" : event.key.toLowerCase()
  if (key) names.push(key)
  const code = event.code
  const fromCode = /^Key[A-Z]$/.test(code)
    ? code.slice(3).toLowerCase()
    : /^Digit[0-9]$/.test(code)
      ? code.slice(5)
      : PUNCTUATION_CODES[code]
  // Respect printed letters on QWERTZ and AZERTY. The physical key is a
  // fallback for symbols (Option+D yields ∂), not a second alphabet.
  if (fromCode && !names.includes(fromCode) && !/^[a-z]$/.test(key)) names.push(fromCode)
  return names
}

const PUNCTUATION_CODES: Record<string, string> = {
  Equal: "=",
  Minus: "-",
  BracketLeft: "[",
  BracketRight: "]",
  Quote: "'",
  Period: ".",
  Comma: ",",
  Slash: "/",
  Semicolon: ";",
  Backslash: "\\",
}

/** `"mod+alt+shift+key"`, with the modifiers in a fixed order. */
function bindingString(mod: boolean, alt: boolean, shift: boolean, key: string): string {
  return `${mod ? "mod+" : ""}${alt ? "alt+" : ""}${shift ? "shift+" : ""}${key}`
}

/** Normalize an authored binding into the same shape {@link bindingString} makes. */
export function normalizeKbd(kbd: string): string {
  const parts = kbd
    .split("+")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
  // A trailing "+" is the key itself (`mod++`), which the split above ate.
  const key = kbd.trim().endsWith("+") ? "+" : (parts.pop() ?? "")
  const set = new Set(parts)
  // "control" always means the physical Control key, including on macOS.
  if (set.has("control")) return "control+" + bindingString(false, set.has("alt"), set.has("shift"), key)
  return bindingString(set.has("mod") || set.has("cmd") || set.has("ctrl"), set.has("alt") || set.has("opt"), set.has("shift"), key)
}

/**
 * Every binding a press could mean, in the same normalized shape
 * {@link normalizeKbd} produces.
 *
 * Exported so the action list's bindings are matched by exactly the same rules
 * as this table's — the mac accelerator split and the `key`/`code` pair are
 * both easy to get subtly wrong a second time.
 */
export function pressedBindings(e: KeyboardEvent): string[] {
  const isMac = isApplePlatform()
  // A press carrying the *other* accelerator is not ours: ⌃C on a Mac belongs
  // to the terminal-ish bindings, not to copy.
  if (e.metaKey && (!isMac || e.ctrlKey)) return []
  const names = pressedKeyNames(e)
  const bindings = isMac && e.ctrlKey ? [] : names.map((name) => bindingString(isMac ? e.metaKey : e.ctrlKey, e.altKey, e.shiftKey, name))
  if (e.ctrlKey) bindings.push(...names.map((name) => "control+" + bindingString(false, e.altKey, e.shiftKey, name)))
  return bindings
}

/** First declaration wins, including after a host has rebound or removed an item. */
export function uiKeyMap(
  items: TLUiActionsContextType | TLUiToolsContextType,
  readonly: boolean,
  accept: (key: string) => boolean,
): Map<string, string> {
  const map = new Map<string, string>()
  for (const item of Object.values(items)) {
    if (item.disabled || (readonly && !item.readonlyOk) || !item.kbd) continue
    for (const raw of item.kbd.split(",")) {
      if (!raw.trim()) continue
      const key = normalizeKbd(raw)
      if (accept(key) && !map.has(key)) map.set(key, item.id)
    }
  }
  return map
}

export function runActionShortcut(
  actions: TLUiActionsContextType,
  map: Map<string, string>,
  e: KeyboardEvent,
): void {
  for (const binding of pressedBindings(e)) {
    const id = map.get(binding)
    const action = id && actions[id]
    if (!action) continue
    e.preventDefault()
    action.onSelect("kbd")
    return
  }
}
