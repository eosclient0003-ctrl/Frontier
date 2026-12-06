/*============================================================================================================================================
                                                          FRACTUREVIEWPORTHOST.H
============================================================================================================================================*/
// 🧩 Port-8091 Viewport Host: 2-row vp-bar, 3D OpenPBR/Energy/Cells/Normals well, leader callout, Diagnostics, Primitive Library & Timeline

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/PixelSpace.h"
#include "Engine/Components/Controls/CapsuleButton.h"
#include "Engine/Components/Controls/ControlAppearance.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Workspaces/Fracture/FractureViewportRenderer.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceSession.h"

#include <imgui.h>

#include <cstdint>
#include <functional>

namespace Frontier::Workspaces::Fracture
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class FractureViewportHost
{
public:
    using WorkspaceSwitchCallback = std::function<void(uint32_t WorkspaceIndex)>;

    FractureViewportHost() = default;
    ~FractureViewportHost() noexcept;

    FractureViewportHost(const FractureViewportHost&)            = delete;
    FractureViewportHost& operator=(const FractureViewportHost&) = delete;

    void AttachRenderer(FractureViewportRenderer* TargetRenderer) noexcept;
    void ConfigureWorkspaceSwitchCallback(WorkspaceSwitchCallback Callback);
    void ConfigureWorkspaceOptionCount(uint32_t Count) noexcept { WorkspaceOptionCount = (Count >= 3u) ? 3u : 2u; }
    void InvalidateRenderCache() noexcept;
    [[nodiscard]] bool QueryDragCaptureActive() const noexcept
    {
        return OrbitDragging || PanDragging || ExplodeSliderDrag || WorkspaceDropdownOpen;
    }
    void ApplySharedViewportDirective(
        ViewportNavigationDirective Directive,
        FractureWorkspaceSession& Session) noexcept;
    [[nodiscard]] bool RenderSharedCanvas(
        PixelSpace& Surface,
        Rectangle2D Bounds,
        FractureWorkspaceSession& Session,
        const PaneInputReading& Input,
        float ScaleFactor,
        bool& OutPointerCaptureActive) noexcept;

    void Render(
        PixelSpace&               Surface,
        Rectangle2D               Bounds,
        FractureWorkspaceSession& Session,
        const ControlPointer&     PointerInput,
        float                     WheelDeltaY = 0.0f) noexcept;

private:
    void UploadRgbaTexture(const std::vector<uint8_t>& RgbaPixels, uint32_t WidthPx, uint32_t HeightPx);

    FractureViewportRenderer* Renderer          = nullptr;
    FractureViewportRenderer  FallbackRenderer  {};
    ImTextureData             ViewportTexture   {};
    uint64_t                  CachedSignature   = 0ull;
    uint32_t                  CachedWidthPx     = 0u;
    uint32_t                  CachedHeightPx    = 0u;
    bool                      OrbitDragging     = false;
    bool                      PanDragging       = false;
    bool                      PanUsesMiddle     = false;
    float                     DragTravelPx      = 0.0f;
    bool                      WorkspaceDropdownOpen       = false;
    Rectangle2D               WorkspaceButtonBounds       {};
    WorkspaceSwitchCallback   WorkspaceSelectionCallback {};
    uint32_t                  WorkspaceOptionCount = 2u;
    float                     LastDragX         = 0.0f;
    float                     LastDragY         = 0.0f;
    bool                      ExplodeSliderDrag = false;
};

} // namespace Frontier::Workspaces::Fracture
