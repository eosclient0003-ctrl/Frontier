# Viewport Workspace Selection, ToolDeck Parity, and GPU Texture Paint Plan

> **Status**: Actionable plan only. No C++ or Slang implementation changes are part of this milestone.
> **Inspection baseline**: `f7473fd` (`Add viewport workspace selector`).
> **Reference baseline**: user-supplied Frontier branch `arena/d929ef36-frontier`, resolved to `bf37028d9a6f7b542d35b2ea9e3d8f34e430e20c`.
> **Implementation gate**: Do not begin the native port until the reference UI has been rendered and captured, the comparison inventory is complete, and this plan has been presented.

---

## 1. Outcome and Scope

Deliver a reliable viewport header with two independent selectors, close the verified ToolDeck control-parity gaps, and replace the native Texture Paint CPU raster path with a Vulkan/Slang GPU path for brush strokes, region fills, and layer compositing. Reuse Frontier's existing dynamic-material implementation; compare it with the pinned Texture Studio reference and change it only where a real, captured discrepancy is confirmed.

| Workstream | Required result |
| :--- | :--- |
| **Scene selector** | Shows supported scene variants for the active project and switches the actual loaded scene. It does not change the active workspace. |
| **Workspace selector** | Continues to switch only between the supported authoring workspaces. It does not change the active scene. |
| **ToolDeck parity** | Every ported control invokes a real native operation or changes a real native setting. Unsupported controls are explicitly omitted or disabled, never presented as working. |
| **Texture Paint GPU path** | Brush, eraser, fill, mask editing, and layer compositing execute on Vulkan/Slang resources without CPU pixel loops or full-texture readbacks during pointer interaction. |
| **Verified material references** | Derez, volcanic/lava, and material-transition behavior is checked against the pinned source and the existing native dynamic-material system. Only proven gaps are in scope. |
| **Evidence** | Deterministic interaction tests, GPU output checks, focused builds, and inspected before/after captures prove the changed behavior. |

### Explicit Scope Decisions

- Keep **scene selection** and **workspace selection** as separate controls in both `ViewportPanel` and `FractureViewportHost`.
- Populate scene choices from a real scene-variant provider. `AutoSpace` currently reports four lobby titles through `ProjectBrowserDisplayDescriptor.ViewTitles`; use their stable variant ordinals. Do not fabricate choices for projects without a provider. Keep the scene control visible but disabled with the current scene identified when there is no supported alternate.
- Treat the reference Fill scopes as **Mesh Part**, **UV Island**, and **Whole Mesh**. The inspected reference selects pixels by precomputed part/island IDs; it does not implement a color-tolerance, contiguous-pixel flood fill. Do not claim or add that separate behavior without a verified source and a separate decision.
- Keep the current native Texture Paint document model and controls as the UI contract. Preserve its 22 PBR channels, masks, supported layer categories, and undo/redo semantics while moving pixel work to GPU storage.
- Keep dynamic materials in `Engine/MaterialSpace/Dynamic/` and `MaterialWorkspace`; do not create a second material system or bind a material to `ControlVehicle` by name. Texture Paint may use a static material/channel result only where the existing document and export formats can represent it.
- Retain a CPU reference path for deterministic comparison and unsupported headless environments, but expose the active rendering mode honestly. A CPU result must not be labelled as GPU output.

---

## 2. Verified Baseline

| Area | Current Frontier behavior | Reference finding / implication |
| :--- | :--- | :--- |
| **Scene / workspace header** | `ViewportPanel` has a workspace dropdown. `FractureViewportHost` has its own workspace dropdown. Neither has a separate scene selector. | ToolDeck separates its “Switch level” control from the `.td-workspace` picker. Implement two controls, not a combined selector. |
| **Project scene loading** | `EditorLifecycle` passes `SceneVariantIndex` to `ProjectEditorSceneAdapter::ConstructEditorScene` when a session is populated. `OpenProjectSpaceSession` can load a requested variant, but there is no live viewport callback for changing it. | `AutoSpaceEditorSceneAdapter::QueryAutoSpaceBrowserDescriptor` exposes four titled lobbies; `ConstructAutoSpaceEditorScene` uses the ordinal to construct the matching lobby. This is the first real scene-switch acceptance case. |
| **Scene-switch lifetime** | `PopulateWorldSceneSession` stops simulation, waits for GPU work, clears the current world/outliner bindings, then constructs the replacement scene. | A live selector must use a safe, failure-aware transition. Do not leave the old scene destroyed if the requested variant fails to construct. |
| **ToolDeck definitions** | Native viewport controls are spread across the Scene and Fracture hosts and their sessions. | `Decks.js` distinguishes exclusive tools, toggles, and one-shot commands; `WorkspaceDocks.js`, `Levels.js`, and `ToolSettings.js` define related controls. Inventory behavior and callbacks, not just labels. |
| **Native Texture Paint** | `TexturePaintSession::RenderSpatialViewportRgba8` and `RenderUvCanvasRgba8` produce CPU raster output. `ApplyViewportPointerStroke` stores paint dabs in the selected layer. Its Fill branch currently changes the selected layer's albedo tint rather than filling a selected region. No Texture Paint-specific Slang shader unit is listed in the inspected CMake/shader paths. | A visible Fill tool is not proof of region fill or GPU painting. Both behaviors need functional output tests. |
| **TextureStudioRemastered paint path** | Not present in this checkout. | Pinned `GpuPaintEngine.js` uses WebGL2 render targets for dab accumulation, stroke-to-layer application, masks, layer compositing, derived normals, and UV gutter dilation. `TexturePaintWorkspace.js` routes ordinary strokes through this GPU path. |
| **TextureStudioRemastered fill path** | Not present in this checkout. | `applyFloodFill` in `TexturePaintEngine.js` scans CPU pixel buffers using part/island IDs for the three scopes, then the workspace uploads the changed CPU pixels to the GPU. This is a verified behavior gap: retain the three scopes, but make the native fill mask and write GPU-side. |
| **Dynamic materials** | Frontier already has `DynamicMaterialRepository`, `DynamicSurfaceResolver`, `DynamicMaterialResolve.slang`, `MaterialPreviewRenderer`, and 13 native presets. `DynamicMaterialVulkanValidation` and `MaterialWorkspaceUIValidation` already exist. | The pinned `animatedVfxCatalog.js` and `animatedVfxKernels.js` contain Derez lattice, molten magma/lava, and material-transition entries (types 47, 48, and 57). Compare these against the existing native `LatticeVoxelDissolve`, `VolcanicPahoehoeMagma`, and `SurfaceMaterialTransition` implementations; do not rebuild features that already exist. |

### Evidence Not Yet Available

- No browser-rendered ToolDeck screenshot has been captured. The earlier `Exhibits/Images/Lifecycle/` screenshots prove only the current one-dropdown behavior.
- The ToolDeck and TextureStudio files inspected so far were fetched from the pinned remote commit; the reference pages have not been served or visually inspected in a browser.
- The older user-mentioned `unassignedinbox/Frontier`, `Frontier-`, and `Frontier-OLD` references have not been compared. Phase 0 must record their exact source revision and relevant file paths before relying on them.

---

## 3. Ordered Implementation Plan

### Phase 0 — Render and Inventory the References

**Purpose:** establish the visual and behavioral baseline before changing native code.

1. Obtain the pinned ToolDeck and TextureStudio reference files in an isolated temporary reference directory. Do not switch the active Git branch.
2. Serve the supplied HTML locally and capture the actual rendered ToolDeck states: scene/level picker open, workspace picker open, primary tool controls, and each relevant workspace view. Capture the Texture Studio paint toolbar, fill-scope controls, layer stack, and the requested dynamic-material previews. Record viewport dimensions, selected options, and source commit beside each capture.
3. Inspect the older user-mentioned references only for requested scene switching, paint/fill, layer composition, and the three named dynamic-material categories. Record source revision and exact files; mark anything absent or ambiguous as unverified.
4. Build a control traceability matrix for the native workspaces registered by `WorkspaceCapabilityRegister` (Frontier/Scene, UV, Pattern, Stamp, Baking, Fracture, SolidArc/Sketcher, Material, and Component Editor) against the matching reference deck definitions. For every reference control, record its category (exclusive selection, toggle, or one-shot command), reference behavior, corresponding native host/session API, current support level, and required evidence. Mark unsupported controls instead of inferring native behavior from a visual label.
5. Trace scene loading from `ProjectEditorSceneRegistry` through `EditorLifecycle`, the AutoSpace adapter, Outliner/Inspector rebinding, simulation shutdown, GPU queue lifetime, and the Fracture source-solid transfer. Inventory input ownership while either dropdown is open.
6. Trace native Texture Paint storage, exports, masks, undo/redo, UV preparation, Vulkan image lifetime, `ComputeDispatchEncoder`, and Slang build conventions. Identify every code path that currently reads or writes CPU channel pixels so that GPU ownership will not leave stale consumers.

**Exit gate:** reference captures are inspected with `read_file`; the traceability matrix distinguishes supported, unsupported, and unverified controls; current CPU/GPU ownership and scene-switch failure cases are documented. No native port begins before this gate and plan review.

### Phase 1 — Separate Scene and Workspace Selection

**Files:** `Engine/Components/Panes/ViewportPanel.{h,cpp}`, `Engine/Workspaces/Fracture/FractureViewportHost.{h,cpp}`, `Engine/Lifecycle/EditorLifecycle.{h,cpp}`, and the scene adapter registry only where its query surface is insufficient.

1. Add independent selector state, displayed captions, option-sheet bounds, and selection callbacks to both viewport hosts. The workspace selector retains its existing Scene/Fracture behavior; the scene selector sends a variant request only.
2. Resolve choices from the active `ProjectEditorSceneAdapter` and its `ProjectBrowserDisplayDescriptor`. Validate the selected ordinal against the returned title count. For AutoSpace, the menu must show its four actual lobby names and preserve the matching `SceneVariantIndex`.
3. Add a lifecycle entry point for a **live** variant request. It must preserve the project path, stop Play/Simulate, end active gizmo drags, drain in-flight Vulkan work, and construct the candidate world before replacing the active world. Update the active variant, scene title, camera, lighting/exposure, Outliner, Inspector, and capture naming only after successful construction. On failure, keep the outgoing scene and its bindings intact and report the diagnostic.
4. When the selector is used from Fracture, refresh the Fracture source geometry from the newly accepted Scene variant or reject the request with a clear reason. Stop fracture simulation and invalidate stale partition/pick data. If either workspace has uncommitted edits, use the existing dirty-document policy or add an explicit confirmation before discarding them.
5. Enforce mutually exclusive overlays. While either selector is open, route pointer/keyboard input only to that selector; do not also paint, orbit, select fracture fragments, trigger toolbar controls, or alter the world. Escape and outside-click dismissal must work without activating the control underneath.
6. Match the reference's visual separation in both headers. Keep each control's selected caption accurate after workspace changes, scene reloads, failures, and returns from Fracture.

**Phase tests:** option enumeration and ordinal mapping; AutoSpace lobby changes from both hosts; workspace changes do not change the scene ordinal; scene changes do not change the active workspace; Escape/outside click and input-ownership tests; failed adapter construction leaves the old world usable; Fracture refresh does not retain stale picks or simulation results.

### Phase 2 — Close Verified ToolDeck Control Gaps

**Files:** only the viewport/workspace host and session files identified by the Phase 0 matrix, plus focused validation sources.

1. Compare each reference control with a native operation. Reuse existing session methods and lifecycle callbacks wherever possible; add a new operation only when the reference behavior is verified and no native operation exists.
2. Preserve the distinction between exclusive tool selection, persistent toggles, and one-shot commands. Give each control a stateful visual indication only when the native setting actually changed.
3. Keep unsupported reference features out of the working toolbar. If the reference layout requires an unavailable option to remain visible, render it disabled with an explicit unsupported explanation and no callback.
4. Recheck input ownership across selector sheets, tool popovers, the Scene canvas, and the Fracture canvas so a click cannot both choose a control and perform a canvas operation.

**Phase tests:** each supported control has a test proving the selected mode or operation changed the expected session/lifecycle reading; unsupported controls cannot invoke a placeholder callback; screenshots show the same supported/disabled distinction as the matrix.

### Phase 3 — Port Texture Paint Pixel Work to Vulkan/Slang

**Files:** `Engine/Workspaces/Texturing/TexturePaintSession.{h,cpp}`, `TexturePaintViewportPane.{h,cpp}`, `TexturePaintWorkspaceHost.{h,cpp}`, new focused units under `Engine/Workspaces/Texturing/`, new Slang units under `Engine/Shaders/`, `CMakeLists.txt`, and a dedicated validation executable/source.

1. **GPU surface preparation:** produce UV-space coverage and per-texel world position, normal, mesh-part ordinal, and UV-island ordinal for each prepared study. Reuse existing geometry preparation; build the region labels once per geometry/resolution, not once per pointer sample.
2. **GPU layer targets:** allocate resolution-matched channel images and masks for the active document. Keep the CPU layer objects as authoring metadata, but make GPU channel images authoritative during interactive painting. Preserve the existing 22 native PBR channels, channel activation, channel opacity/blend, layer order, folder visibility, part filtering, stamps/text, procedural layers, and mask controls to the extent each exists in the native document format.
3. **Brush and eraser:** send interpolated 3D/UV hit samples and brush parameters to Slang; accumulate live dabs into GPU stroke targets; present the live result; apply it to the selected layer or mask on release. Support channel masks and the existing color/roughness/metalness/height behavior before expanding to any additional verified channels.
4. **Fill:** add the three verified scope controls (Mesh Part, UV Island, Whole Mesh). For each click, sample only the clicked region identifiers, build the scope mask in GPU work, then write the selected brush channels to the current layer/mask. Do not walk all texels on the CPU or upload CPU-mutated pixel arrays. Keep full-surface Fill-layer property editing distinct from the Fill tool's region operation.
5. **Layer composition:** implement GPU composition in the native bottom-to-top order. Preserve per-layer visibility/opacity, channel-specific blending, masks, folder visibility, part filters, paint coverage, and supported procedural/material/fill contributions. Keep the CPU compositor as the comparison oracle until GPU results pass parity checks.
6. **Derived outputs:** port the verified reference operations needed by the native export contract, including height-derived normal extraction and UV gutter dilation. Keep authored Normal-channel behavior distinct from a normal derived from Height; verify UV seams and mesh-part boundaries.
7. **Undo/redo and readback:** capture a GPU-resident pre-edit copy or equivalent bounded GPU history at stroke/fill boundaries, not per dab. Enforce a documented memory limit and deterministic eviction policy. Avoid whole-texture CPU reads during strokes, fills, composition, or ordinary viewport presentation. Permit bounded readback only for explicit export/save, single-pixel sampling, or validation; keep the CPU document synchronized at those explicit boundaries.
8. **Vulkan presentation and recovery:** present GPU output through the existing native image/ImGui route. Handle resize, resolution changes, missing optional features, device loss, and teardown without leaked or stale image handles. Expose whether the active result is GPU or CPU reference output.

**Phase tests:** deterministic 3D and UV strokes; stroke interpolation and erase; Mesh Part/UV Island/Whole Mesh fills; mask editing; selected-channel writes; opacity/blend ordering; undo/redo; output export; height-to-normal and UV edge dilation. Track readback calls and assert there are no full-texture reads on the pointer-interaction path.

### Phase 4 — Verify Dynamic Material Parity Without Duplicating the System

**Files:** reference-side `Experimental/TextureStudioRemastered/Engine/Materials/animatedVfxCatalog.js`, `animatedVfxKernels.js`, relevant workspace/engine files; native `Engine/MaterialSpace/Dynamic/`, `Engine/Shaders/MaterialSpace/`, and existing material validations only if a confirmed delta exists.

1. Render the reference materials at captured, recorded clock/progress settings. Inspect Derez lattice dissolve (type 47), molten magma/lava (type 48), and the material transition (type 57), including their exposed controls and animated seam behavior.
2. Compare those results with the existing native `LatticeVoxelDissolve`, `VolcanicPahoehoeMagma`, and `SurfaceMaterialTransition` recipes, `DynamicSurfaceResolver`, and Vulkan Slang output. Use the same specimen, camera, time, and progress where both systems permit it.
3. Record visual and parameter differences before editing. Port only confirmed gaps into the existing generic native recipes/shaders. Keep project-specific names and `ControlVehicle` as preview content, not shader dependencies.
4. Extend GPU validation to cover these three presets and time/progress changes. Do not claim all 13 materials or animated material painting are complete from a screenshot of the Material Workspace alone.

**Exit gate:** each material change has a pinned reference capture, a native before/after capture, and a deterministic CPU/Vulkan validation. If the old reference source does not resolve to an exact implementation, mark it unverified and do not port it.

### Phase 5 — Cross-Platform Validation and Completion Evidence

1. Run the focused Scene/Fracture selector and workspace-host validations, followed by the relevant `TexturePaintWorkspaceUIValidation`, new GPU paint validation, `DynamicMaterialRecipeValidation`, `DynamicMaterialVulkanValidation`, and `MaterialWorkspaceUIValidation` targets.
2. Capture the two independent header dropdowns in Scene and Fracture, a successful and rejected scene change, supported ToolDeck control states, and GPU Texture Paint brush/fill/layer-composite results. Inspect every PNG at full size; reference images from the old one-selector feature do not count as proof of the new flow.
3. Build the Editor profile and run focused CTest tests locally. Run the Linux and Windows CI/build checks for the implementation commits; record exact workflow run IDs and commits. No cross-platform result is claimed by this documentation-only plan milestone.
4. Record known capability limits (unsupported reference tools, non-provider scenes, GPU fallback conditions, export-only readback) in the completion report and native workspace documentation.

---

## 4. Acceptance Criteria

| Acceptance | Passing evidence |
| :--- | :--- |
| The Scene selector and Workspace selector are visibly separate in both native viewport headers. | Inspected Scene and Fracture screenshots show both controls with independent captions. |
| Selecting a scene loads the corresponding real project variant from either host. | Test proves the chosen AutoSpace ordinal, title, scene contents, and Outliner/Inspector bindings agree. |
| Scene load failure cannot destroy the active scene. | A failing adapter test leaves the old scene interactive, with its active variant and bindings unchanged. |
| Workspace selection never changes the scene; scene selection never changes the active workspace. | Lifecycle and host interaction tests assert both invariants. |
| Dropdown interaction does not leak input to the canvas or another toolbar control. | Pointer, keyboard, Escape, and outside-click tests cover both hosts and overlays. |
| Every ToolDeck control claimed as supported has an observable native effect. | Traceability matrix links each supported row to an operation and a passing interaction test. |
| GPU strokes, region fills, masks, and layer composition alter actual output. | Headless Vulkan validation confirms non-zero deterministic output changes for each operation and compares against the CPU reference within documented tolerances. |
| Mesh Part, UV Island, and Whole Mesh fills match the verified reference semantics. | Region-label fixtures prove the selected scope changes and unrelated regions remain unchanged. |
| Interactive paint and fill do not use CPU texel loops or full-texture readback. | Instrumented validation records zero full-texture reads on pointer interaction and fill dispatch paths. |
| Existing native PBR channels, undo/redo, and export remain correct. | Round-trip and output checks cover all retained channels and supported layer/mask types. |
| Lava, Derez, and transition behavior is not duplicated or tied to one named specimen. | Three pinned reference comparisons plus native Vulkan validations show only proven deltas in the existing dynamic-material system. |
| Linux and Windows build/test claims match the exact implementation commit. | Recorded CI run IDs reference the commit that contains the validated code and captures. |

---

## 5. Reference and Workspace Paths

| Source | Relevance |
| :--- | :--- |
| [Pinned ToolDeck reference branch](https://github.com/eosclient0001-rgb/Frontier/tree/arena%2Fd929ef36-frontier) at `bf37028d9a6f7b542d35b2ea9e3d8f34e430e20c` | `Experimental/ProjectZeroEditor/Prototypes/ToolDeck/ToolDeck.html`, `Decks.js`, `WorkspaceDocks.js`, `Levels.js`, and `ToolSettings.js`; source inspected, browser captures pending. |
| [Pinned TextureStudioRemastered reference](https://github.com/eosclient0001-rgb/Frontier/tree/arena%2Fd929ef36-frontier/Experimental/TextureStudioRemastered) at the same commit | `Engine/GpuPaintEngine.js`, `Engine/TexturePaintEngine.js`, `Workspaces/TexturePaintWorkspace.js`, `Engine/Materials/animatedVfxCatalog.js`, and `Engine/Materials/animatedVfxKernels.js`; source inspected, browser captures pending. |
| `Engine/Components/Panes/ViewportPanel.{h,cpp}` | Shared Scene viewport and current workspace selector. |
| `Engine/Lifecycle/EditorLifecycle.{h,cpp}` and `Engine/Lifecycle/ProjectEditorSceneRegistry.{h,cpp}` | Project scene construction, current variant index, active Scene/Fracture transitions, and adapter registry. |
| `Projects/AutoSpace/Source/Editor/AutoSpaceEditorSceneAdapter.cpp` | Four named project scene variants and variant-index resolution. |
| `Engine/Workspaces/Fracture/FractureViewportHost.{h,cpp}` | Separate Fracture viewport and workspace selector. |
| `Engine/Workspaces/Texturing/TexturePaintSession.{h,cpp}`, `TexturePaintViewportPane.{h,cpp}`, and `TexturePaintWorkspaceHost.{h,cpp}` | Native Texture Paint layer/session, CPU preview, tool input, and current fill behavior. |
| `Engine/MaterialSpace/Dynamic/`, `Engine/Shaders/MaterialSpace/`, and `Engine/Workspaces/Material/` | Existing 13-preset dynamic-material implementation and native preview. |
| `Exhibits/TexturePaintWorkspaceUIValidation.cpp`, `Exhibits/DynamicMaterialVulkanValidation.cpp`, `Exhibits/MaterialWorkspaceUIValidation.cpp` | Existing UI/material validations; none currently proves native GPU Texture Paint strokes or region fills. |
| `Documentation/Plans/README.md`, `Automation/BuildMarkdownViewer.py`, and `Documentation/Plans/MarkdownStudioViewer.html` | Plan index and Markdown Studio build/view workflow. |
