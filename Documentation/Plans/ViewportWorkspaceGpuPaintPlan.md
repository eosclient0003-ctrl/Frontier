# UV-First Workspace Context, Viewport & GPU Paint Plan

> **Status**: Revised, actionable plan. This documentation change does not include C++ or Slang implementation.
> **Active milestone**: Integrate the UV workspace into workspace-specific sidebars and make its split 2D/3D view the first implementation target.
> **Code inspection baseline**: `f7473fd` (`Add viewport workspace selector`); the previous documentation-only version is `de1c392`.
> **Reference baseline**: user-supplied Frontier branch `arena/d929ef36-frontier`, resolved to `bf37028d9a6f7b542d35b2ea9e3d8f34e430e20c`.
> **Implementation gate**: Do not begin native implementation until the open Scene “active layer” meaning below is confirmed, the UV-first plan has been reviewed, and the relevant current/reference UI states have been captured.

---

## 1. Outcome and Active Scope

The first implementation milestone is the **UV workspace**, not a broad rollout across every workspace. Selecting a workspace must select its own Outliner and Inspector panels as well as its central content. While UV is active, the user must be able to switch the Outliner view between the UV Outliner and a Scene Outliner filtered to the active Scene layer. The Scene filter semantics are an explicit open decision; UV face-allocation layers must not be silently treated as Scene object layers.

The UV workspace must show its **2D UV-chart viewport and 3D Surface viewport at the same time** in the requested split-header/split-viewport arrangement. These are two views of the same UV document/session, not independent documents. A workspace-context change must not close or replace either view.

| Active UV milestone requirement | Intended result |
| :--- | :--- |
| **Workspace-owned sidebars** | Activating UV presents `UVOutlinerPanel` and `UVInspectorPanel`; activating another workspace presents that workspace’s Outliner and Inspector. The workspace switch changes panel ownership and central content together. |
| **Scene Outliner access from UV** | A compact carousel, tab, or equivalent context switch makes the Scene Outliner available without leaving UV. The UV workspace’s Outliner remains the default context. Initially, this is an Outliner-only context switch: the UV Inspector stays active beside the Scene Outliner unless the user requests otherwise. |
| **Active Scene layer filter** | The alternate Scene Outliner shows only rows belonging to the confirmed active Scene layer. Do not implement the filter by comparing Scene rows with UV `PriorityAllocationLayer` ordinals unless the user explicitly confirms that mapping and a valid cross-domain identity is defined. |
| **Simultaneous UV views** | Default UV layout is side-by-side `2D UV` and `3D Surface`, both visible and interactive. Selection and UV edits are reflected in both views through the shared UV session. |
| **No workspace bleed** | Changing the Outliner context does not switch workspaces, alter the active UV layer, change Scene visibility, or discard a selection. Changing workspaces replaces both sidebars with the target workspace’s panels. |

### Not in the active milestone

- Do not implement every workspace’s sidebars or redesign unrelated workspaces yet. UV is first; the existing Scene/Fracture paths must remain functional while UV is integrated.
- Do not begin the wider ToolDeck parity inventory, live Scene-variant selector, Texture Paint GPU port, or dynamic-material comparison until the UV milestone passes its exit gate. The deferred requirements remain below for traceability.
- No C++/Slang implementation is part of this plan-review milestone.

---

## 2. Verified Current State

| Area | Current native behavior | Consequence for the plan |
| :--- | :--- | :--- |
| **Main editor workspace identity** | `EditorLifecycle::EditorAuthoringWorkspace` currently contains `Scene` and `Fracture`. Its registered left, center, and right presenters dispatch to Scene or Fracture content. UV is not a value in that selector. | UV integration must join the workspace activation/panel-routing model, not only add another central viewport tab. Keep Scene selection separate from workspace selection. |
| **UV host and dock panes** | `UVWorkspaceHost::RegisterDockPanes` registers a UV Outliner on the left, `2D UV` in the central dock group, `3D Surface` as a central right split, and the UV Inspector on the right. FeatureSet mode also registers peer workspace panes. | A side-by-side UV arrangement already exists as a host layout. It is not yet evidence that changing the main editor workspace swaps to these UV side panels and preserves both central panes. |
| **UV session binding** | `UVWorkspaceHost` attaches its 2D viewport host, 3D viewport host, Outliner, and Inspector to one `UVWorkspaceSession`. Both viewport hosts use the same workspace document and framebuffer/session data. | Preserve the shared document/session and synchronized interaction when integrating the host. Do not create duplicate UV state for each pane. |
| **UV split controls** | The session initializes to `Split2DAnd3D`; UV viewport preferences hold a split ratio. Dedicated 2D/3D hosts lock their individual projection modes, while the outer dock split is currently configured by `UVWorkspaceHost`. | Keep both dedicated panes visible in the integrated UV workspace. Treat the outer dock splitter/layout preference separately from the combined viewport’s internal split ratio; do not assume they are interchangeable. |
| **UV Outliner and Inspector** | `UVOutlinerPanel` manages mesh-part organization and UV layers. `UVInspectorPanel` contains Pack, Unwrap, UDIM, Shading, and Check controls. These are real workspace panels, not placeholders. | These panels are the required UV sidebar pair. The Scene Outliner alternate must not replace the UV Inspector or silently discard UV panel state. |
| **Existing UV “active layer”** | `PriorityAllocationLayer` partitions faces in a UV `PolygonNetwork` using `Face::PriorityLayerOrdinal`; it carries a UV-layer title, tint, target UDIM, and target share. `UVWorkspaceSession::SelectPriorityLayer` updates the 2D/3D render options and selects that layer’s faces. | This is a UV mesh-face allocation/selection concept. It is not, by itself, proof of Scene object membership or the Scene Outliner’s active layer. |
| **Scene Outliner data** | The generic Scene Outliner stores scene entries and parent/enclosure relationships. The inspected `OutlinerRecordEntry` and `EditorLifecycle` paths did not establish a Scene active-layer membership model or a mapping from Scene rows to UV face partitions. | Resolve the Scene-layer source and membership before implementing the requested filter. A folder, slot category, or UV layer must not be assumed to be the missing Scene-layer model. |
| **Previous selector evidence** | The earlier one-dropdown screenshots and CI runs predate workspace-specific sidebars and the UV-first split integration. | They do not prove the new sidebar context switch, Scene layer filter, or simultaneous UV split behavior. Capture and inspect current evidence for those requirements. |

### Current source anchors

- `Engine/Lifecycle/EditorLifecycle.{h,cpp}` — current Scene/Fracture workspace identity and generic Outliner/Viewport/Inspector presenters.
- `Engine/Lifecycle/DesktopWorkspaceLaunch.cpp` — UV host startup/registration path, separate from the current `EditorLifecycle` enum.
- `Engine/Workspaces/UV/UVWorkspaceHost.{h,cpp}` — UV side panels and dock-pane layout.
- `Engine/Workspaces/UV/UVWorkspaceSession.{h,cpp}` — shared session, selected UV priority layer, and viewport preferences.
- `Engine/Workspaces/UV/UVOutlinerPanel.{h,cpp}`, `UVInspectorPanel.{h,cpp}`, and `UVViewportHost.{h,cpp}` — existing workspace-specific UI.
- `Engine/GeometrySpace/Network/{FacePartitionRegister.h,PolygonNetwork.h}` — UV face-layer records and face ordinals.
- `Engine/Components/Panes/OutlinerPanel.{h,cpp}` — generic Scene Outliner entries, hierarchy, and selection model.

---

## 3. Decision Required Before Scene Filtering

### Scene “active layer” is not yet mapped to the UV layer model

The UV `PriorityAllocationLayer` is a per-face partition inside a UV geometry document. Its selected ordinal filters/targets faces in UV operations and rendering. The Scene Outliner lists Scene entries (objects and their hierarchy). No source inspected so far establishes that each Scene entry has an owning `PriorityAllocationLayer`, or that a Scene active-layer token already exists. These concepts must remain distinct until the intended mapping is confirmed.

**Open question for the user:** When the Scene Outliner is opened from UV, what does “only the active layer” mean?

1. **A Scene object layer/collection** — a Scene-side active layer with Scene entries assigned to it; independent of UV face layers. This is the clean separation suggested by the inspected data model.
2. **The selected UV `PriorityAllocationLayer`** — only if an explicit, stable mapping from Scene entries to UV face partitions is intended; no such mapping has been verified.
3. **Another layer concept** — specify the intended owner and what rows should appear.

Until this is answered, the plan requires a Scene Outliner context switch but leaves the source of the active-layer filter as a **blocked design decision**. Do not code an ordinal comparison or invent Scene membership semantics. The proposed default is that this switch changes only the Outliner view; the UV Inspector and both UV viewports remain active.

---

## 4. Revised Ordered Plan — UV First

### Phase 0 — Confirm semantics and capture the UV baseline

**Purpose:** ground the integration and filter design in the user’s decision and the current host behavior.

1. Resolve the Scene active-layer question in §3. Record the owning Scene data type, how a Scene row becomes a member, how the active layer is selected, and what “only” means for nested folders (for example, whether a parent is shown when it contains matching descendants).
2. Trace the current host startup and activation path from `DesktopWorkspaceLaunch` and `UVWorkspaceHost` through `EditorLifecycle`, workspace capabilities, dock-pane presenters, and the Scene/Fracture sessions. Identify the narrowest integration point that activates the UV Outliner, UV Inspector, and both UV viewports together.
3. Capture the current Scene and UV states at a recorded viewport size. Inspect the actual dock layout, pane headers, splitter, active UV layer, Scene row selection, and both viewports. Prior screenshots of the old workspace dropdown do not count as evidence for these states.
4. Write a control/ownership matrix for: active workspace, Outliner context, Inspector owner, Scene row selection, UV layer selection, 2D viewport input, and 3D viewport input. Mark what remains independent and what synchronizes.
5. Confirm that Scene Outliner filtering is read-only presentation, not a mutation of Scene visibility, hierarchy, or UV face assignment. Document how Scene selection behaves while UV remains active; do not implicitly replace the UV document’s geometry with a selected Scene row unless an explicit handoff is designed.

**Exit gate:** the active-layer owner and row-membership rule are documented; current panel and viewport behavior is captured; workspace activation, Outliner context, selection, and splitter ownership are explicit. No native implementation begins before plan review.

### Phase 1 — Integrate UV workspace panels and context switch

**Primary files:** `Engine/Lifecycle/EditorLifecycle.{h,cpp}`, `Engine/Lifecycle/DesktopWorkspaceLaunch.cpp`, `Engine/Workspaces/UV/UVWorkspaceHost.{h,cpp}`, and focused workspace/UI validation sources. Adjust the smallest necessary shared dock/panel API only after Phase 0 confirms the integration seam.

1. **Activate workspace as a panel set.** Add UV to the appropriate workspace activation path so activation chooses the UV workspace’s Outliner, Inspector, and central viewports together. Keep Scene and Fracture routing behavior intact. Do not treat the viewport selector as a substitute for Outliner/Inspector switching.
2. **Keep panel state owned by each workspace.** UV activation presents `UVOutlinerPanel` plus `UVInspectorPanel`; switching away and back must not reconstruct or reset UV layer, tab, UDIM, splitter, and viewport state unnecessarily. Other workspace-specific panel content remains owned by its own host/session.
3. **Add the Outliner context control.** In the UV Outliner header, provide a clear carousel/tab/switch between `UV Outliner` (default) and `Scene Outliner`. Changing this context must leave UV active, leave the UV Inspector visible, and leave both central UV viewports visible. Keep context selection separate from the workspace picker.
4. **Implement the confirmed Scene filter.** Filter Scene Outliner rows through the Scene active-layer membership defined in Phase 0. Keep parent rows only according to the agreed descendant rule. Filtering must not toggle visibility or reparent entries. If the selected Scene item is outside the filtered set, define and test whether its selection is retained or cleared; never retarget a UV face selection by ordinal coincidence.
5. **Define safe Scene selection behavior.** Scene Outliner rows use the Scene selection model. UV component/layer selection stays in `UVWorkspaceSession`. Any selection-to-UV geometry handoff requires an explicit source mapping and is outside the filter itself; do not silently bind an arbitrary Scene row to the UV document.
6. **Preserve input ownership.** The Outliner context control owns its pointer/keyboard interaction while open. A context-switch click must not also select a Scene row, change the UV layer, or operate either viewport. Escape/outside-click behavior must be consistent with existing pane controls.
7. **Keep the Scene/Workspace distinction.** Workspace switching changes which workspace panels and center content are active. The Scene Outliner context switch only changes the Outliner presentation while the current workspace remains active. A future live Scene-variant selector remains a separate control and a deferred workstream.

**Phase tests:** switch Scene → UV → Scene without changing the loaded Scene variant; verify UV activates the UV Outliner/Inspector and both UV views; switch UV Outliner ↔ Scene Outliner without changing workspace, UV layer, Inspector, or viewport visibility; filter nested Scene rows per the confirmed rule; verify Scene and UV selections remain in their own domains; verify input cannot leak through the context control; switch away and back while retaining UV session/layout state.

### Phase 2 — Make the simultaneous 2D/3D UV split the default integrated layout

**Files:** `Engine/Workspaces/UV/UVWorkspaceHost.{h,cpp}`, `UVViewportHost.{h,cpp}`, relevant workspace/dock layout configuration, and UV UI validation.

1. **Show both panes at once.** The active UV workspace opens with `2D UV` and `3D Surface` visible side-by-side in the central region. Use the requested split-header/split-viewport arrangement: identify the two view roles clearly, keep their appropriate per-view controls available, and make the split state explicit in the UV workspace header/context.
2. **Keep views synchronized.** Both hosts continue to consume the same `UVWorkspaceSession` and document. Selection, unwrap/pack edits, active UV layer display, and revision changes must be reflected in both viewports without creating a second asset/session.
3. **Preserve meaningful per-view interaction.** 2D tools operate in UV/chart space and 3D tools operate on the surface. Pointer capture, navigation, picking, and transform input belong only to the pane under the pointer. Shared selection is intentional; camera/navigation input is not accidentally routed to both panes.
4. **Expose a real adjustable dock split.** Keep the 2D/3D dock divider resizeable and persist its own preferred ratio per UV workspace/session. Do not reuse the combined viewport’s `SplitRatioNormalized` unless Phase 0 proves it is the same ratio and lifetime. On resize and workspace return, avoid collapsing either viewport below its usable minimum.
5. **Keep split as the default.** If a solo 2D or solo 3D mode remains available, it is an explicit temporary layout choice. Returning to Split restores both panes and the saved ratio; the default workspace activation must not land on a hidden/tabbed 2D or 3D peer.

**Phase tests:** both central pane presenters are active and visible by default; divider resizing persists; UV edits and selection changes update both views; 2D and 3D navigation remain independent; pane input does not leak across the divider; workspace switch-away/back restores the split and both viewport states.

### Phase 3 — UV-focused visual and cross-platform validation

1. Add deterministic validation for workspace activation and side-panel ownership, the Outliner context switch, the confirmed active-layer filter, shared UV session binding, split visibility, splitter persistence, and input ownership.
2. Capture Scene default, UV default, UV with Scene Outliner context, and the UV split while editing/selecting. Inspect the images at full size. Include the active-layer name and membership rule in test evidence.
3. Run the focused UV workspace/pane validations and relevant CTest cases; build the supported Editor/FeatureSet target. Record exact commands, targets, and commit for any future claims. Do not claim the old one-dropdown screenshots prove these changes.
4. Phase exit requires all UV acceptance criteria in §5 to pass. Only then should the broader deferred workstreams be re-sequenced with the user.

---

## 5. UV Milestone Acceptance Criteria

| Acceptance | Passing evidence |
| :--- | :--- |
| Workspace activation changes both Outliner and Inspector to workspace-owned panels. | Scene → UV → Scene interaction test observes the correct presenters and retains each workspace’s state. |
| UV activation presents the UV Outliner and UV Inspector. | Inspected UI capture and panel-owner validation show the UV layer/mesh Outliner and five-tab UV Inspector. |
| The Scene Outliner can be opened without leaving UV. | Context-switch test keeps UV active, UV Inspector visible, and both UV viewports visible. |
| Scene Outliner shows only entries in the confirmed active Scene layer. | Membership fixture proves matching entries and agreed ancestors appear; non-members do not; Scene visibility/hierarchy is unchanged. This criterion remains blocked until §3 is answered. |
| UV `PriorityAllocationLayer` is not implicitly treated as a Scene object layer. | A test with unrelated ordinals confirms no accidental cross-domain filtering; any mapping is explicit and documented. |
| 2D UV and 3D Surface are both visible in the default UV layout. | Full-size capture plus dock reading proves both central panes are simultaneously presented, not merely registered or tabbed. |
| Both views operate on one UV document/session. | UV selection/edit/revision tests show consistent output in both panes without a duplicate session. |
| Split size persists and input remains correctly scoped. | Divider-resize, workspace-switch, navigation, and pointer-ownership tests pass for both viewports. |
| Workspace and Scene context switches are independent. | Interaction tests show neither switch mutates the other selector, Scene variant, UV active layer, or unrelated selection. |

No Texture Paint GPU, dynamic-material, universal ToolDeck, or all-workspace parity criterion is part of this UV milestone.

---

## 6. Deferred Workstreams — Do Not Start Until UV Exit Gate

The following requirements remain on the roadmap from the prior plan. They are intentionally deferred; they are not prerequisites for the UV implementation milestone except where Phase 0 needs a narrow host integration trace.

### 6.1 Separate live Scene selection from workspace selection

- Keep scene selection and workspace selection as separate controls in `ViewportPanel` and `FractureViewportHost`.
- Resolve scene choices from the active `ProjectEditorSceneAdapter` and `ProjectBrowserDisplayDescriptor`; AutoSpace exposes four named variants with stable ordinals. Do not fabricate choices when no provider exists.
- Add a failure-aware live variant transition: stop Play/Simulate, end gizmo drags, drain Vulkan work, construct a candidate before replacing the active world, and keep the outgoing scene/bindings intact on failure.
- When used from Fracture, refresh or safely reject stale source geometry, pick state, and simulation. Preserve workspace/scene selector independence and input ownership.
- This workstream follows UV acceptance and remains separate from the UV Scene Outliner context switch.

### 6.2 Broader ToolDeck parity inventory

- Render and capture the pinned ToolDeck reference before visual-port work. The reference separates exclusive tools, persistent toggles, and one-shot commands.
- Build a control traceability matrix for supported native workspaces. Every claimed control must invoke a real native operation/setting; unsupported controls must be omitted or clearly disabled, never presented as functional from a label alone.
- Recheck input ownership across selector sheets, tool popovers, Scene canvas, and Fracture canvas.

### 6.3 Vulkan/Slang GPU Texture Paint

**Existing gap:** `TexturePaintSession::RenderSpatialViewportRgba8` and `RenderUvCanvasRgba8` produce CPU raster output; `ApplyViewportPointerStroke` stores paint dabs in the selected layer; the Fill branch changes the selected layer’s albedo tint rather than filling a selected region. The pinned reference’s ordinary strokes use WebGL2 GPU render targets, while its flood fill scans CPU pixel buffers using mesh-part/UV-island IDs and then uploads the changed pixels.

**Deferred target:** preserve native document semantics and move interactive pixel work to Vulkan/Slang without CPU texel loops/full-texture readback on the pointer path.

1. Prepare UV coverage plus per-texel world position, normal, mesh-part ordinal, and UV-island ordinal once per geometry/resolution.
2. Keep CPU layer objects as metadata; allocate GPU channel images and masks as authoritative during interactive painting. Preserve the native 22 PBR channels, active channel state, opacity/blend, layer order, folders, part filters, masks, and supported procedural/text/stamp behavior.
3. Dispatch interpolated brush/eraser dabs to Slang GPU stroke targets; apply to the selected layer or mask at stroke end. Preserve channel-specific behavior.
4. Add the three verified fill scopes—Mesh Part, UV Island, Whole Mesh—with GPU region masks/writes. Do not confuse full-surface Fill-layer property editing with a region-fill operation. Do not claim the reference implements a color-tolerance contiguous flood fill; inspected source does not establish that behavior.
5. Composite layers on GPU in native order, preserving visibility, opacity, blend, masks, folder state, part filters, and supported layer contributions. Keep the CPU compositor as a comparison oracle until parity is measured.
6. Port only outputs needed by native export, including verified height-derived normal extraction and UV gutter dilation; keep authored Normal distinct from height-derived Normal.
7. Use bounded GPU undo/redo snapshots at stroke/fill boundaries, with documented memory/eviction policy. Permit readback only for explicit export/save, single-pixel sampling, or validation.
8. Present via the existing Vulkan/ImGui route; handle resize, feature fallback, device loss, and teardown. Report CPU/GPU mode honestly.

**Deferred tests:** deterministic 2D/3D stroke and erase, three region fills, masks, selected channels, blend/opacity, undo/redo, export, height-to-normal, UV gutters, and instrumentation proving no full-texture read on interactive paths. Reference behavior and implementation details are pinned at the source links in §7.

### 6.4 Verify dynamic-material references without duplicating the native system

- Compare pinned reference Derez lattice dissolve (type 47), molten magma/lava (type 48), and material transition (type 57) against existing native `LatticeVoxelDissolve`, `VolcanicPahoehoeMagma`, and `SurfaceMaterialTransition` implementations.
- Capture reference and native output at recorded specimen/camera/time/progress settings; edit only proven gaps in the generic native recipes/shaders. Do not create a parallel material system or bind behavior to a specimen name.
- Require deterministic native Vulkan checks and before/after evidence. Do not claim all 13 native presets or animated material painting from a Material Workspace screenshot alone.

---

## 7. References and Related Files

| Source | Relevance |
| :--- | :--- |
| [Pinned ToolDeck reference branch](https://github.com/eosclient0001-rgb/Frontier/tree/arena%2Fd929ef36-frontier) at `bf37028d9a6f7b542d35b2ea9e3d8f34e430e20c` | `Experimental/ProjectZeroEditor/Prototypes/ToolDeck/ToolDeck.html`, `Decks.js`, `WorkspaceDocks.js`, `Levels.js`, and `ToolSettings.js`; source inspected, browser captures pending. |
| [Pinned TextureStudioRemastered reference](https://github.com/eosclient0001-rgb/Frontier/tree/arena%2Fd929ef36-frontier/Experimental/TextureStudioRemastered) at the same commit | `Engine/GpuPaintEngine.js`, `Engine/TexturePaintEngine.js`, `Workspaces/TexturePaintWorkspace.js`, `Engine/Materials/animatedVfxCatalog.js`, and `Engine/Materials/animatedVfxKernels.js`; source inspected, browser captures pending. |
| `Engine/Workspaces/UV/README.md` and `Documentation/Plans/UVWorkspaceArchitecturePlan.md` | Existing UV workspace controls, layout, and architecture background. |
| `Engine/Lifecycle/EditorLifecycle.{h,cpp}`, `DesktopWorkspaceLaunch.cpp`, and `Engine/Workspaces/WorkspaceCapabilityRegister.{h,cpp}` | Current editor/workspace activation and UV host construction/registration paths. |
| `Engine/Workspaces/UV/UVWorkspaceHost.{h,cpp}`, `UVWorkspaceSession.{h,cpp}`, `UVOutlinerPanel.{h,cpp}`, `UVInspectorPanel.{h,cpp}`, and `UVViewportHost.{h,cpp}` | UV panel ownership, shared session, split viewports, and active UV layer behavior. |
| `Engine/Components/Panes/OutlinerPanel.{h,cpp}` and `Engine/GeometrySpace/Network/{FacePartitionRegister.h,PolygonNetwork.h}` | Scene tree records and the distinct UV face-partition layer model. |
| `Engine/Workspaces/Texturing/TexturePaintSession.{h,cpp}`, `TexturePaintViewportPane.{h,cpp}`, and `TexturePaintWorkspaceHost.{h,cpp}` | Deferred native Texture Paint session, CPU preview, tool input, and current Fill behavior. |
| `Engine/MaterialSpace/Dynamic/`, `Engine/Shaders/MaterialSpace/`, and `Engine/Workspaces/Material/` | Existing dynamic-material system; compare only after the UV milestone. |
| `Exhibits/TexturePaintWorkspaceUIValidation.cpp`, `Exhibits/DynamicMaterialVulkanValidation.cpp`, and `Exhibits/MaterialWorkspaceUIValidation.cpp` | Existing validations; none proves the deferred native GPU Texture Paint region-fill path. |
| `Documentation/Plans/README.md`, `Automation/BuildMarkdownViewer.py`, and `Automation/ServeMarkdownStudio.py` | Plan index and Markdown Studio rebuild/live-preview workflow. |
