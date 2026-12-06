/*============================================================================================================================================
                                                              UVWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Dual-deployment UV Workspace host mounting StandaloneWorkspace (FrontierUV) or FeatureSet docked panes + ContentBrowser integration

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Configuration/BuildConfiguration.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/Workspaces/UV/UVInspectorPanel.h"
#include "Engine/Workspaces/UV/UVOutlinerPanel.h"
#include "Engine/Workspaces/UV/UVViewportHost.h"
#include "Engine/Workspaces/UV/UVWorkspaceSession.h"

#if FRONTIER_EDITOR_ENABLED
#include "Engine/Editor/Explorer/ContentBrowser.h"
#endif

#include <cstdint>
#include <filesystem>
#include <string>
#include <string_view>

namespace Frontier
{
class InspectorPanel;
class OutlinerPanel;
}

namespace Frontier::Workspaces
{

enum class UVWorkspaceSidebarMode : uint8_t
{
    UV    = 0u,
    Scene = 1u,
};

class UVWorkspaceHost
{
public:
    UVWorkspaceHost();

    void ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept;
    [[nodiscard]] bool AttachVulkanRasterizer(GeometricRaster::UVWorkspaceRasterizer* BoundRasterizer);

    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel);
#if FRONTIER_EDITOR_ENABLED
    void AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser);
#endif

    [[nodiscard]] bool IntakeExternalFileDrop(
        const std::filesystem::path& DroppedPath,
        std::string&                 OutDiagnostic);

    void AttachSceneSidebar(OutlinerPanel* SceneOutliner, InspectorPanel* SceneInspector) noexcept;
    void ConfigureSidebarMode(UVWorkspaceSidebarMode Mode) noexcept;
    [[nodiscard]] UVWorkspaceSidebarMode QuerySidebarMode() const noexcept { return SidebarMode; }
    void ConfigurePresentation(double DeltaSeconds, float ScaleFactor) noexcept;
    void SynchronizeSceneGeometrySelection(
        const GeometrySpace::PolygonNetwork* SourceNetwork,
        uint32_t                             SelectionIdentifier,
        std::string_view                     SceneObjectTitle);
    void PresentOutlinerSidebar();
    void PresentInspectorSidebar();

    void RegisterDockPanes(
        Components::HeadlessWorkspaceDockContainer& DockContainer,
        bool InitiallyVisible = true,
        bool IncludeFeatureSetPeers = true,
        float CentralSplitRatio = -1.0f,
        bool IncludeSidebarPanes = true);
    void ConfigureDockPaneVisibility(
        Components::HeadlessWorkspaceDockContainer& DockContainer,
        bool Visible) noexcept;
    [[nodiscard]] bool QueryDockPanesRegistered() const noexcept
    {
        return RegisteredDockContainer != nullptr && Viewport2DPaneToken.Valid() && Viewport3DPaneToken.Valid() &&
               (!SidebarPanesRegistered || (OutlinerPaneToken.Valid() && InspectorPaneToken.Valid()));
    }
    [[nodiscard]] float QueryCentralSplitRatio() const noexcept;
    void ConfigureCentralSplitRatio(float SplitRatio) noexcept;
    [[nodiscard]] bool RenderSharedViewport(
        PixelSpace& Surface,
        Rectangle2D Bounds,
        const PaneInputReading& Input,
        double DeltaSeconds,
        Point2D PhysicalScreenOrigin,
        float ScaleFactor,
        bool& OutPointerCaptureActive);
    [[nodiscard]] bool QueryRasterizerAttached() const noexcept { return RasterizerAttached; }

    [[nodiscard]] UVWorkspaceSession&       AccessSession() noexcept       { return Session; }
    [[nodiscard]] const UVWorkspaceSession& InspectSession() const noexcept { return Session; }
    [[nodiscard]] UVOutlinerPanel&          AccessOutliner() noexcept      { return Outliner; }
    [[nodiscard]] UVViewportHost&           AccessViewportHost() noexcept  { return ViewportHost2D; }
    [[nodiscard]] UVViewportHost&           Access2DViewportHost() noexcept { return ViewportHost2D; }
    [[nodiscard]] UVViewportHost&           Access3DViewportHost() noexcept { return ViewportHost3D; }
    [[nodiscard]] UVInspectorPanel&         AccessInspector() noexcept     { return Inspector; }
    [[nodiscard]] uint32_t                  QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }

private:
    void PresentSidebarContextControl();

    Configuration::EngineConfiguration ActiveEngineConfig {};
    UVWorkspaceSession                 Session            {};
    UVOutlinerPanel                    Outliner           {};
    UVViewportHost                     ViewportHost2D     {};
    UVViewportHost                     ViewportHost3D     {};
    UVInspectorPanel                   Inspector          {};
    OutlinerPanel*                     SceneOutliner      = nullptr;
    InspectorPanel*                    SceneInspector     = nullptr;
    Components::HeadlessWorkspaceDockContainer* RegisteredDockContainer = nullptr;
    Components::WorkspaceDockPaneToken OutlinerPaneToken {};
    Components::WorkspaceDockPaneToken Viewport2DPaneToken {};
    Components::WorkspaceDockPaneToken Viewport3DPaneToken {};
    Components::WorkspaceDockPaneToken InspectorPaneToken {};
    UVWorkspaceSidebarMode             SidebarMode       = UVWorkspaceSidebarMode::UV;
    bool                               SidebarPanesRegistered = true;
    double                             PresentationDeltaSeconds = 1.0 / 60.0;
    float                              PresentationScaleFactor = 1.0f;
    uint32_t                           RegisteredTabCount = 0u;
    bool                               RasterizerAttached = false;
    bool                               SharedViewportDividerDragging = false;
    bool                               SharedKeyboardFocus2D = false;
    bool                               HasSynchronizedSceneSelection = false;
    bool                               LastSceneSelectionWasValid = false;
    bool                               LastSceneSelectionLoadFailed = false;
    uint32_t                           LastSceneSelectionIdentifier = 0u;
    const GeometrySpace::PolygonNetwork* LastSceneSourceNetwork = nullptr;
    uint64_t                           LastSceneNetworkRevision = 0ull;
    uint64_t                           LastSceneUVRevision = 0ull;
    uint64_t                           LastSceneShadingRevision = 0ull;
    std::string                        LastSceneObjectTitle {};
    ContentBrowserPanel*               BoundBrowserPanel  = nullptr;
#if FRONTIER_EDITOR_ENABLED
    Editor::Explorer::ContentBrowser*  BoundBrowser       = nullptr;
#endif
};

} // namespace Frontier::Workspaces
