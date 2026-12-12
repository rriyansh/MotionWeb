# Sampled layout checks

Add `data-motion-safe` to visible elements that must stay inside the stage. Use
`data-motion-label="Headline"` for a readable diagnostic, and give peers the
same `data-motion-collision="ui"` value only when those peers must not overlap.
Inside a `data-motion-layout="studio"` stage, ungrouped safe boxes share the content group and collision markers alone also enroll a layer. Elsewhere an explicit shared group is required. The checker skips ancestors paired with descendants and boxes in different groups. `data-motion-decoration` excludes an element and its descendants so
intentional, clipped decorative layers can extend past the stage.

Checks use viewport-sized axis-aligned bounding rectangles after transforms.
They allow a one-pixel tolerance and ignore hidden/zero-area layers. They do
not measure ink, shadows, glyphs, pseudo-elements, rotated polygon
intersections, clip paths, or unmarked elements. Simple HTML scroll/client
size differences and untransformed in-flow overflow ancestors are checked;
aggregate scroll sizes are ignored for containers with marked decorations.
transformed and out-of-flow clipping is not comprehensively detected.

`POST /api/export/stream` accepts an optional `geometryCheck` value:

- `off` (default outside studio media): no geometry checks.
- `report`: emit geometry samples and continue rendering.
- `strict` (default for studio media): emit the failing sample and stop without publishing an attachment
  on a declared collision, bounds error, clipping, truncated report, or if
  no visible layers were checked on any frame. Every rendered
  frame is checked before screenshot capture.

Supported only for rendered media. Up to nine routine progress reports are
emitted in both modes, plus the first failing frame in strict mode if it
falls between reports. Report mode checks only those nine evenly distributed
frame indices, including the first and last; it can miss issues between
samples. Strict mode checks every raster frame, not continuous time between
frames. Each report includes the zero-based `frame` index, `checkedFrames`
and `totalFrames`. An empty report with zero checked layers
does not verify the composition. A sample scans at most 512 annotations,
measures at most 64 visible safe layers, and reports at most 24 issues;
limits set `truncated: true` and are enforced in strict mode.

The browser preview uses the same evaluator at its current timeline time.
Export checks run offline in the existing script-disabled rendering context at
the selected resolution, not in the scaled editor viewport.
