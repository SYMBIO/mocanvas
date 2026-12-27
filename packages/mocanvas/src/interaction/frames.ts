import { Box, createShapeId, getIndicesBetween, sortByIndex, type Editor, type ShapeId, type UnknownShape } from "@mocanvas/editor"

/** Measure in the common parent's space, before clipping by the old frame. */
function siblingBounds(editor: Editor, shapes: readonly UnknownShape[]) {
  return Box.FromPoints(shapes.flatMap((shape) => {
    const transform = editor.getShapeLocalTransform(shape)
    return transform.applyToPoints(editor.getShapeGeometry(shape).bounds.corners)
  }))
}

export function nextFrameName(editor: Editor): string {
  const count = editor.getCurrentPageShapes().filter((s) => s.type === "frame").length
  return "Frame " + (count + 1)
}

/** Wrap just the selected siblings, preserving their paint order and page transforms. */
export function frameSelection(editor: Editor): void | false {
  if (!editor.hasShapeUtil("frame") || editor.getIsReadonly()) return false
  const shapes = sortByIndex(editor.getSelectedShapes())
  const top = shapes.at(-1)
  if (!top || shapes.some((s) => s.parentId !== top.parentId || editor.isShapeOrAncestorLocked(s))) return false
  const bounds = siblingBounds(editor, shapes)
  const id = createShapeId()
  editor.markHistoryStoppingPoint("frame selection")
  editor.run(() => {
    editor.createShape({
      id,
      type: "frame",
      x: bounds.x,
      y: bounds.y,
      parentId: top.parentId,
      index: top.index,
      props: { w: Math.max(1, bounds.w), h: Math.max(1, bounds.h), name: nextFrameName(editor) },
    })
    editor.reparentShapes(shapes, id)
    editor.select(id)
  })
}

/** Default breathing room {@link fitFrameToContent} leaves around the content. */
const DEFAULT_FRAME_PADDING = 32

/**
 * Resize a frame — or any frame-like container — so it fits its children,
 * with `padding` around them.
 *
 * The frame's children keep their page positions: the frame moves and resizes
 * around them rather than the other way round, so fitting a frame never
 * disturbs the drawing inside it. A frame with no children is left alone,
 * because shrinking it to nothing would make it unclickable.
 */
export function fitFrameToContent(editor: Editor, id: ShapeId, opts: { padding?: number } = {}): void {
  const frame = editor.getShape(id)
  if (!frame || !editor.isShapeFrameLike(frame)) return

  const childIds = editor.getSortedChildIdsForParent(id)
  if (childIds.length === 0) return

  const children = childIds.map((childId) => editor.getShape(childId)!)
  const bounds = siblingBounds(editor, children)
  const padding = opts.padding ?? DEFAULT_FRAME_PADDING
  const dx = bounds.minX - padding
  const dy = bounds.minY - padding
  const origin = editor.getShapeLocalTransform(frame).applyToPoint({ x: dx, y: dy })

  editor.markHistoryStoppingPoint("fit frame to content")
  editor.run(() => {
    editor.updateShape({
      id,
      type: frame.type,
      x: origin.x,
      y: origin.y,
      props: { w: Math.max(1, bounds.w + padding * 2), h: Math.max(1, bounds.h + padding * 2) },
    } as never)
    // The children are positioned relative to the frame, so moving the frame
    // would drag them along; shifting them back by the same amount is what
    // keeps them where they were on the page.
    if (dx !== 0 || dy !== 0) {
      editor.updateShapes(
        children.map((child) => ({ id: child.id, type: child.type, x: child.x - dx, y: child.y - dy })),
      )
    }
  })
}

/**
 * Remove the frames among `ids`, keeping what was inside them.
 *
 * The children are reparented to the frame's own parent first and then the
 * frame is deleted, so "remove frame" un-groups rather than destroys — which is
 * the only reading that makes it safe to reach for. Ids that are not frames are
 * ignored, so passing the whole selection is fine.
 */
export function removeFrame(editor: Editor, ids: readonly ShapeId[]): void {
  const frames = ids
    .map((id) => editor.getShape(id))
    .filter((shape): shape is NonNullable<typeof shape> => shape !== undefined && editor.isShapeFrameLike(shape))
  if (frames.length === 0) return

  editor.markHistoryStoppingPoint("remove frame")
  editor.run(() => {
    for (const frame of frames) {
      const childIds = editor.getSortedChildIdsForParent(frame.id)
      if (childIds.length > 0) {
        // Release into the frame's slot. Appending would put the contents
        // above unrelated layers that previously covered the frame.
        const siblings = editor.getSortedChildIdsForParent(frame.parentId)
        const above = siblings[siblings.indexOf(frame.id) + 1]
        const ceiling = above && editor.getShape(above)?.index
        const indices = getIndicesBetween(frame.index, ceiling, childIds.length)
        editor.reparentShapes(childIds, frame.parentId)
        editor.updateShapes(childIds.map((id, i) => ({ id, type: editor.getShape(id)!.type, index: indices[i]! })))
      }
    }
    editor.deleteShapes(frames.map((frame) => frame.id))
  })
}
