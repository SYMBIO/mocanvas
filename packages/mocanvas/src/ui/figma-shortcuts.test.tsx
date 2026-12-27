// @vitest-environment jsdom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createShapeId, createStore, Editor, loadEngineSync, MocanvasUiProvider, type TLUiOverrides } from "@mocanvas/editor"
import { defaultBindingUtils } from "../bindings"
import { defaultShapeUtils } from "../shapes"
import { defaultTools } from "../tools"
import { buildDefaultActionItems, buildDefaultToolItems } from "./tools-context"
import { ActionShortcuts } from "./useActionShortcuts"
import { useKeyboardShortcuts } from "./useKeyboardShortcuts"
import { ToolShortcuts } from "./useToolShortcuts"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const wasm = readFileSync(resolve(__dirname, "../../../wasm/pkg/mocanvas_bg.wasm"))
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.restoreAllMocks()
})

function mount(chrome = true, overrides: TLUiOverrides = {}) {
  const host = document.createElement("div")
  document.body.appendChild(host)
  const editor = new Editor({
    store: createStore(),
    shapeUtils: defaultShapeUtils,
    bindingUtils: defaultBindingUtils,
    tools: defaultTools,
    engine: loadEngineSync(wasm),
    getContainer: () => host,
  })
  editor.updateViewportScreenBounds({ x: 0, y: 0, w: 1000, h: 800 })
  const a = createShapeId("a"), b = createShapeId("b"), c = createShapeId("c")
  editor.createShapes([a, b, c].map((id, i) => ({ id, type: "geo", x: 90 * i, y: 30 * i, props: { w: 40, h: 50 } })))
  editor.history.clear()
  const root = createRoot(host)
  function Probe() {
    useKeyboardShortcuts(editor, { tools: !chrome })
    if (!chrome) return null
    return (
      <MocanvasUiProvider editor={editor} defaultActions={buildDefaultActionItems} defaultTools={buildDefaultToolItems} overrides={overrides}>
        <ToolShortcuts />
        <ActionShortcuts />
      </MocanvasUiProvider>
    )
  }
  act(() => root.render(<Probe />))
  cleanups.push(() => {
    act(() => root.unmount())
    editor.dispose()
    host.remove()
  })
  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = host) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })
    act(() => { target.dispatchEvent(event) })
    return event.defaultPrevented
  }
  return { editor, host, press, a, b, c }
}

const shift = { shiftKey: true }
const ctrl = { ctrlKey: true }

describe.each([true, false])("Figma bindings with chrome = %s", (chrome) => {
  it("keeps the shifted tool, flip and locking shortcuts distinct", () => {
    const { editor, press, a, b } = mount(chrome)
    editor.select(a, b)
    press("a")
    expect(editor.getCurrentToolId()).toBe("frame")
    press("L", shift)
    expect(editor.getCurrentToolId()).toBe("arrow")
    expect(editor.getShape(a)?.isLocked).toBe(false)
    press("l")
    expect(editor.getCurrentToolId()).toBe("line")
    press("P", shift)
    expect(editor.getCurrentToolId()).toBe("draw")
    press("v")
    press("H", shift)
    expect(editor.getCurrentToolId()).toBe("select")
    expect(editor.getShape(a)?.x).toBe(90)
    press("V", shift)
    expect(editor.getShape(a)?.y).toBe(30)
    press("L", { ...shift, ...ctrl })
    expect(editor.getShape(a)?.isLocked).toBe(true)
    press("L", { ...shift, ...ctrl })
    expect(editor.getShape(a)?.isLocked).toBe(false)
  })

  it("handles Shift symbols, Czech number keys, numpad and the old zoom aliases once", () => {
    const { editor, press } = mount(chrome)
    editor.select(editor.getCurrentPageShapes()[0]!.id)
    const fit = vi.spyOn(editor, "zoomToFit")
    const selection = vi.spyOn(editor, "zoomToSelection")
    const reset = vi.spyOn(editor, "resetZoom")
    const zoom = vi.spyOn(editor, "zoomIn")
    press("!", { code: "Digit1", ...shift })
    press("1", { code: "Digit1", ...shift })
    press("1", ctrl)
    expect(fit).toHaveBeenCalledTimes(3)
    press("@", { code: "Digit2", ...shift })
    expect(selection).toHaveBeenCalledTimes(1)
    expect(editor.getZoomLevel()).toBeGreaterThan(1)
    press(")", { code: "Digit0", ...shift })
    expect(reset).toHaveBeenCalledTimes(1)
    press("+", { code: "Equal", ...shift })
    press("+", { code: "NumpadAdd" })
    expect(zoom).toHaveBeenCalledTimes(2)
    press("\\", ctrl)
    expect(editor.getInstanceState().isFocusMode).toBe(true)
  })

  it("distinguishes Command, Control and Option on a Mac", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel")
    const { editor, press, a, b, c } = mount(chrome)
    editor.select(a, b, c)
    press("∂", { code: "KeyD", altKey: true })
    expect(editor.getShape(a)?.x).toBe(180)
    const distribute = vi.spyOn(editor, "distributeShapes")
    press("˙", { code: "KeyH", ctrlKey: true, altKey: true })
    expect(distribute).toHaveBeenCalledExactlyOnceWith([a, b, c], "horizontal")
    expect(press("d", ctrl)).toBe(false)
    expect(editor.getCurrentPageShapes()).toHaveLength(3)
    press("d", { metaKey: true })
    expect(editor.getCurrentPageShapes()).toHaveLength(6)
  })

  it("wraps only the selection, drills down, skips locked siblings, and steps back out", () => {
    const { editor, press, a, b, c } = mount(chrome)
    editor.select(c, a, b)
    press("g", { ...ctrl, altKey: true })
    const frame = editor.getOnlySelectedShape()!
    expect(frame.type).toBe("frame")
    expect(frame.props).toMatchObject({ w: 220, h: 110 })
    expect(editor.getSortedChildIdsForParent(frame.id)).toEqual([a, b, c])
    editor.toggleLock([b])
    press("Enter")
    expect(editor.getSelectedShapeIds()).toEqual([a])
    expect(press("Tab")).toBe(true)
    expect(editor.getSelectedShapeIds()).toEqual([c])
    press("Tab", shift)
    expect(editor.getSelectedShapeIds()).toEqual([a])
    press("Enter", shift)
    expect(editor.getSelectedShapeIds()).toEqual([frame.id])
    press("G", { ...shift, ...ctrl })
    expect(editor.getShape(frame.id)).toBeUndefined()
    expect(editor.getShapePageBounds(c)).toMatchObject({ x: 180, y: 60 })
    expect(editor.getShape(b)?.isLocked).toBe(true)
  })

  it("frames siblings in a rotated parent without moving them and undoes in one step", () => {
    const { editor, press, a, b, c } = mount(chrome)
    const parentId = createShapeId("parent")
    editor.createShape({ id: parentId, type: "frame", x: 100, y: 150, rotation: Math.PI / 3 })
    editor.reparentShapes([a, b], parentId)
    editor.select(b, a)
    press("g", { ...ctrl, altKey: true })
    const id = editor.getOnlySelectedShape()!.id
    expect(editor.getShape(id)?.parentId).toBe(parentId)
    expect(editor.getShape(c)?.parentId).toBe(editor.getCurrentPageId())
    expect(editor.getShapePageBounds(b)!.x).toBeCloseTo(90)
    expect(editor.getShapePageBounds(b)!.y).toBeCloseTo(30)
    press("z", ctrl)
    expect(editor.getShape(id)).toBeUndefined()
    expect(editor.getShape(a)?.parentId).toBe(parentId)
  })

  it("changes stacking order and inverts the selection", () => {
    const { editor, press, a, b, c } = mount(chrome)
    const order = () => editor.getSortedChildIdsForParent(editor.getCurrentPageId())
    editor.select(a)
    press("]")
    expect(order()).toEqual([b, c, a])
    press("[", ctrl)
    expect(order()).toEqual([b, a, c])
    press("{", { ...ctrl, ...shift, code: "BracketLeft" })
    expect(order()).toEqual([a, b, c])
    press("A", { ...ctrl, ...shift })
    expect(editor.getSelectedShapeIds()).toEqual([b, c])
  })

  it("undoes arranging, stacking and opacity as separate gestures", () => {
    const { editor, press, a, b, c } = mount(chrome)
    editor.select(a, b)
    press("6")
    press("a", { altKey: true })
    expect(editor.getShape(b)?.x).toBe(0)
    press("]")
    expect(editor.getSortedChildIdsForParent(editor.getCurrentPageId())).toEqual([c, a, b])
    press("z", ctrl)
    expect(editor.getSortedChildIdsForParent(editor.getCurrentPageId())).toEqual([a, b, c])
    expect(editor.getShape(b)?.x).toBe(0)
    press("z", ctrl)
    expect(editor.getShape(b)).toMatchObject({ x: 90, opacity: 0.6 })
    press("z", ctrl)
    expect(editor.getShape(b)?.opacity).toBe(1)
  })

  it("restores the stacking position when a frame is removed", () => {
    const { editor, press, a, b, c } = mount(chrome)
    editor.select(a, b)
    press("g", { ...ctrl, altKey: true })
    press("Backspace", ctrl)
    expect(editor.getSortedChildIdsForParent(editor.getCurrentPageId())).toEqual([a, b, c])
  })

  it("pastes supported properties without replacing geometry or distributing the selection", () => {
    const { editor, press, a, b, c } = mount(chrome)
    editor.updateShape({ id: a, type: "geo", opacity: 0.63, props: { color: "red", geo: "ellipse" } })
    editor.select(a)
    press("c", { ...ctrl, altKey: true })
    const distribute = vi.spyOn(editor, "distributeShapes")
    editor.select(b, c)
    press("v", { ...ctrl, altKey: true })
    expect(distribute).not.toHaveBeenCalled()
    expect(editor.getShape(b)).toMatchObject({ x: 90, opacity: 0.63, props: { color: "red", geo: "rectangle" } })
    expect(editor.getShape(c)?.opacity).toBe(0.63)
    press("z", ctrl)
    expect(editor.getShape(b)?.opacity).toBe(1)
    expect(editor.getShape(c)?.opacity).toBe(1)
    press("V", { ...ctrl, ...shift, altKey: true })
    expect(distribute).toHaveBeenCalledExactlyOnceWith([b, c], "vertical")
  })

  it("opens one media picker and removes it on cancel", () => {
    const { press } = mount(chrome)
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {})
    press("K", { ...ctrl, ...shift })
    press("K", { ...ctrl, ...shift, repeat: true })
    expect(click).toHaveBeenCalledTimes(1)
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    expect(input.accept).toBe("image/*,video/*")
    input.dispatchEvent(new Event("cancel"))
    expect(input.isConnected).toBe(false)
  })

  it("fits a rotated frame to its unclipped content without shifting its child", () => {
    const { editor, press, a } = mount(chrome)
    const id = createShapeId("frame")
    editor.createShape({ id, type: "frame", x: 300, y: 210, rotation: Math.PI / 4 })
    editor.reparentShapes([a], id)
    editor.updateShape({ id: a, type: "geo", x: -40, y: 110, rotation: 0 })
    const before = editor.getShapePageBounds(a)!
    editor.select(id)
    press("R", { ...ctrl, altKey: true, ...shift })
    expect(editor.getShape(id)?.props).toMatchObject({ w: 40, h: 50 })
    expect(editor.getShapePageBounds(a)!.x).toBeCloseTo(before.x)
    expect(editor.getShapePageBounds(a)!.y).toBeCloseTo(before.y)
  })

  it("types an opacity as one undoable edit and keeps the entry local to the selection", () => {
    const { editor, press, a, b } = mount(chrome)
    editor.select(a)
    press("2")
    expect(editor.getShape(a)?.opacity).toBe(0.2)
    press("5")
    expect(editor.getShape(a)?.opacity).toBe(0.25)
    press("z", ctrl)
    expect(editor.getShape(a)?.opacity).toBe(1)
    press("0")
    press("0")
    expect(editor.getShape(a)?.opacity).toBe(0)
    press("0")
    expect(editor.getShape(a)?.opacity).toBe(1)
    editor.select(b)
    press("5")
    expect(editor.getShape(b)?.opacity).toBe(0.5)
  })

  it("restores the previous tool after Space or Z, key repeats, focus loss and explicit switches", () => {
    const { editor, press } = mount(chrome)
    press("o")
    expect(press(" ", { code: "Space" })).toBe(true)
    expect(editor.getCurrentToolId()).toBe("hand")
    press(" ", { code: "Space", repeat: true })
    window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space" }))
    expect(editor.getCurrentToolId()).toBe("geo")
    expect(editor.getStateDescendant("geo")).toMatchObject({ geo: "ellipse" })
    press("z")
    expect(editor.getCurrentToolId()).toBe("zoom")
    window.dispatchEvent(new Event("blur"))
    expect(editor.getCurrentToolId()).toBe("geo")
    press(" ")
    press("t")
    window.dispatchEvent(new KeyboardEvent("keyup", { key: " " }))
    expect(editor.getCurrentToolId()).toBe("text")
  })

  it("leaves typing, controls, foreign events and readonly shapes alone", () => {
    const { editor, press, host, a } = mount(chrome)
    expect(press("Tab")).toBe(false)
    editor.select(a)
    for (const tag of ["input", "select", "textarea", "button"]) {
      const field = document.createElement(tag)
      host.appendChild(field)
      expect(press("Tab", {}, field)).toBe(false)
      expect(press(" ", {}, field)).toBe(false)
      expect(press("Enter", {}, field)).toBe(false)
    }
    const label = document.createElement("div")
    label.setAttribute("contenteditable", "true")
    host.appendChild(label)
    expect(press("L", shift, label)).toBe(false)
    expect(press("a", { isComposing: true })).toBe(false)
    const outside = document.createElement("button")
    document.body.appendChild(outside)
    expect(press("a", {}, outside)).toBe(false)
    outside.remove()
    press("Enter")
    expect(editor.getEditingShapeId()).toBe(a)
    expect(press("a")).toBe(false)
    editor.setEditingShape(null)
    editor.updateInstanceState({ isReadonly: true })
    expect(press("d", ctrl)).toBe(false)
    expect(press("L", shift)).toBe(false)
    expect(press("1")).toBe(false)
    expect(editor.getShape(a)?.opacity).toBe(1)
    expect(press("h")).toBe(true)
    expect(editor.getCurrentToolId()).toBe("hand")
  })
})

it("respects a host rebinding a shifted tool", () => {
  const { editor, press } = mount(true, {
    tools: (_editor, tools) => ({ ...tools, arrow: { ...tools["arrow"]!, kbd: "shift+x" } }),
  })
  expect(press("L", shift)).toBe(false)
  expect(editor.getCurrentToolId()).toBe("select")
  press("X", shift)
  expect(editor.getCurrentToolId()).toBe("arrow")
})
