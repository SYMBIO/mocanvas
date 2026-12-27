import { GeoShapeGeoStyle, isPageId, type Editor, type ParentId, type ShapeId, type SharedStyleMap } from "@mocanvas/editor"

function selectableChildren(editor: Editor, parentId: ParentId) {
  return editor.getSortedChildIdsForParent(parentId).filter((id) => !editor.isShapeOrAncestorLocked(id) && !editor.isShapeHidden(id))
}

export function selectInverse(editor: Editor): void {
  const selected = new Set(editor.getSelectedShapeIds())
  const shapes = editor.getSelectedShapes()
  const parent = shapes[0]?.parentId ?? editor.getFocusedGroupId()
  if (shapes.some((shape) => shape.parentId !== parent)) return
  editor.setSelectedShapes(selectableChildren(editor, parent).filter((id) => !selected.has(id)))
}

/** Keep Tab available to the page unless there is actually a sibling to visit. */
export function selectSibling(editor: Editor, step: 1 | -1): void | false {
  const shape = editor.getOnlySelectedShape()
  if (!shape || !editor.isIn("select.idle")) return false
  const siblings = selectableChildren(editor, shape.parentId)
  const index = siblings.indexOf(shape.id)
  if (index < 0 || siblings.length < 2) return false
  editor.select(siblings[(index + step + siblings.length) % siblings.length]!)
}

export function selectChild(editor: Editor): void | false {
  const shape = editor.getOnlySelectedShape()
  if (!shape || !editor.isIn("select.idle") || editor.isShapeOrAncestorLocked(shape)) return false
  const [first] = selectableChildren(editor, shape.id)
  if (first) {
    editor.setFocusedGroup(shape.id)
    editor.select(first)
  } else if (!editor.getIsReadonly() && editor.getShapeUtil(shape).canEdit(shape)) {
    editor.setEditingShape(shape.id)
  } else return false
}

export function selectParent(editor: Editor): void | false {
  if (!editor.isIn("select.idle") || !editor.getSelectedShapeIds().length) return false
  const focused = editor.getFocusedGroup()
  if (focused && editor.getSelectedShapes().every((s) => s.parentId === focused.id)) {
    editor.popFocusedGroupId()
  } else {
    if (editor.getSelectedShapes().every((s) => isPageId(s.parentId))) return false
    editor.selectParentShape()
  }
}

// The first digit takes effect immediately. A second digit on the same selection
// refines it without inserting an extra undo boundary.
const opacityEntry = new WeakMap<Editor, { ids: ShapeId[]; time: number; digit: number }>()

export function resetOpacityEntry(editor: Editor): void {
  opacityEntry.delete(editor)
}

export function setOpacity(editor: Editor, event: KeyboardEvent): void | false {
  const ids = editor.getSelectedShapeIds()
  if (!ids.length || ids.some((id) => editor.isShapeOrAncestorLocked(id))) return false
  if (event.repeat) return
  const digit = Number(/^\d$/.test(event.key) ? event.key : event.code.slice(-1))
  const last = opacityEntry.get(editor)
  if (last && event.timeStamp - last.time < 600 && last.ids.length === ids.length && last.ids.every((id, i) => ids[i] === id)) {
    resetOpacityEntry(editor)
    editor.setOpacityForSelectedShapes((last.digit * 10 + digit) / 100)
  } else {
    opacityEntry.set(editor, { ids, time: event.timeStamp, digit })
    editor.markHistoryStoppingPoint("opacity")
    editor.setOpacityForSelectedShapes(digit === 0 ? 1 : digit / 10)
  }
}

// Keep the style clipboard local to this editor. An object's type, dimensions,
// position and text are content, even though geo kind is exposed as a style.
const properties = new WeakMap<Editor, { styles: SharedStyleMap; opacity: number }>()

export function copyProperties(editor: Editor): void | false {
  const shape = editor.getOnlySelectedShape()
  if (!shape) return false
  properties.set(editor, { styles: editor.getSharedStyles(), opacity: shape.opacity })
}

export function pasteProperties(editor: Editor): void | false {
  const saved = properties.get(editor)
  const shapes = editor.getSelectedShapes()
  if (!saved || !shapes.length || shapes.some((s) => editor.isShapeOrAncestorLocked(s))) return false
  editor.markHistoryStoppingPoint("paste properties")
  editor.run(() => {
    for (const [style, value] of saved.styles) {
      if (style !== GeoShapeGeoStyle && value.type === "shared") editor.setStyleForSelectedShapes(style, value.value)
    }
    editor.setOpacityForSelectedShapes(saved.opacity)
  })
}
