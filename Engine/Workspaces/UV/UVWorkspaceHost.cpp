/*============================================================================================================================================
                                                             UVWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of UVWorkspaceHost registering StandaloneWorkspace / FeatureSet docked tabs, external drops & ContentBrowser integration

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/UV/UVWorkspaceHost.h"
#include "Engine/Components/Controls/CapsuleButton.h"
#include "Engine/Components/Panes/InspectorPanel.h"
#include "Engine/Components/Panes/OutlinerPanel.h"

#include <algorithm>
#include <cmath>
#include <array>
#include <cctype>
#include <imgui.h>

namespace Frontier::Workspaces
{

namespace
{

[[nodiscard]] std::string NormalizeLowerExt(const std::filesystem::path& FilePath)
{
    std::string Ext = FilePath.extension().string();
    std::transform(Ext.begin(), Ext.end(), Ext.begin(), [](unsigned char Ch) { return static_cast<char>(std::tolower(Ch)); });
    return Ext;
}

} // namespace

UVWorkspaceHost::UVWorkspaceHost()
{
    Outliner.AttachSession(&Session);
    ViewportHost2D.ConfigureHostRole(UVViewportHostMode::Dedicated2D);
    ViewportHost2D.AttachSession(&Session);
    ViewportHost3D.ConfigureHostRole(UVViewportHostMode::Dedicated3D);
    ViewportHost3D.AttachSession(&Session);
    Inspector.AttachSession(&Session);
}

void UVWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

bool UVWorkspaceHost::AttachVulkanRasterizer(GeometricRaster::UVWorkspaceRasterizer* BoundRasterizer)
{
    RasterizerAttached = Session.AttachVulkanRasterizer(BoundRasterizer);
    return RasterizerAttached;
}

void UVWorkspaceHost::AttachSceneSidebar(OutlinerPanel* TargetOutliner, InspectorPanel* TargetInspector) noexcept
{
    SceneOutliner = TargetOutliner;
    SceneInspector = TargetInspector;
    if (SceneOutliner == nullptr || SceneInspector == nullptr)
    {
        SidebarMode = UVWorkspaceSidebarMode::UV;
    }
}

void UVWorkspaceHost::ConfigureSidebarMode(UVWorkspaceSidebarMode Mode) noexcept
{
    const UVWorkspaceSidebarMode ResolvedMode =
        (Mode == UVWorkspaceSidebarMode::Scene && SceneOutliner != nullptr && SceneInspector != nullptr)
            ? UVWorkspaceSidebarMode::Scene
            : UVWorkspaceSidebarMode::UV;
    if (SidebarMode != ResolvedMode)
    {
        SidebarMode = ResolvedMode;
        WorkspaceAppearance::ResetAllPanePointerOwnership();
    }
}

void UVWorkspaceHost::ConfigurePresentation(double DeltaSeconds, float ScaleFactor) noexcept
{
    PresentationDeltaSeconds = std::isfinite(DeltaSeconds) && DeltaSeconds > 0.0 ? DeltaSeconds : 1.0 / 60.0;
    PresentationScaleFactor = std::clamp(std::isfinite(ScaleFactor) ? ScaleFactor : 1.0f, 0.25f, 4.0f);
}

void UVWorkspaceHost::SynchronizeSceneGeometrySelection(
    const GeometrySpace::PolygonNetwork* SourceNetwork,
    uint32_t                             SelectionIdentifier,
    std::string_view                     SceneObjectTitle)
{
    const bool HasValidSource = SourceNetwork != nullptr && SelectionIdentifier != 0u &&
        !SourceNetwork->Faces.empty();
    if (!HasValidSource)
    {
        if (!HasSynchronizedSceneSelection || LastSceneSelectionWasValid)
        {
            Session.ClearSceneGeometrySelection();
        }
        HasSynchronizedSceneSelection = true;
        LastSceneSelectionWasValid = false;
        LastSceneSelectionLoadFailed = false;
        LastSceneSelectionIdentifier = 0u;
        LastSceneSourceNetwork = nullptr;
        LastSceneNetworkRevision = 0ull;
        LastSceneUVRevision = 0ull;
        LastSceneShadingRevision = 0ull;
        LastSceneObjectTitle.clear();
        return;
    }

    const std::string_view ResolvedTitle = SceneObjectTitle.empty()
        ? std::string_view(SourceNetwork->NetworkTitle)
        : SceneObjectTitle;
    const bool SameSource = HasSynchronizedSceneSelection && LastSceneSelectionWasValid &&
        LastSceneSelectionIdentifier == SelectionIdentifier &&
        LastSceneSourceNetwork == SourceNetwork &&
        LastSceneNetworkRevision == SourceNetwork->NetworkRevision &&
        LastSceneUVRevision == SourceNetwork->UVRevision &&
        LastSceneShadingRevision == SourceNetwork->ShadingRevision;
    if (SameSource)
    {
        if (Session.SceneGeometrySourceActive && !ResolvedTitle.empty() &&
            std::string_view(LastSceneObjectTitle) != ResolvedTitle)
        {
            LastSceneObjectTitle = ResolvedTitle;
            Session.Asset.Network.NetworkTitle = LastSceneObjectTitle;
            Session.StatusBannerText = "Scene geometry · " + LastSceneObjectTitle;
        }
        return;
    }

    const bool SameFailedSource = HasSynchronizedSceneSelection && LastSceneSelectionLoadFailed &&
        LastSceneSelectionIdentifier == SelectionIdentifier &&
        LastSceneSourceNetwork == SourceNetwork &&
        LastSceneNetworkRevision == SourceNetwork->NetworkRevision &&
        LastSceneUVRevision == SourceNetwork->UVRevision &&
        LastSceneShadingRevision == SourceNetwork->ShadingRevision;
    if (SameFailedSource)
    {
        return;
    }

    if (!Session.LoadSceneGeometry(*SourceNetwork, ResolvedTitle))
    {
        Session.ClearSceneGeometrySelection();
        HasSynchronizedSceneSelection = true;
        LastSceneSelectionWasValid = false;
        LastSceneSelectionLoadFailed = true;
        LastSceneSelectionIdentifier = SelectionIdentifier;
        LastSceneSourceNetwork = SourceNetwork;
        LastSceneNetworkRevision = SourceNetwork->NetworkRevision;
        LastSceneUVRevision = SourceNetwork->UVRevision;
        LastSceneShadingRevision = SourceNetwork->ShadingRevision;
        LastSceneObjectTitle = ResolvedTitle;
        return;
    }

    HasSynchronizedSceneSelection = true;
    LastSceneSelectionWasValid = true;
    LastSceneSelectionLoadFailed = false;
    LastSceneSelectionIdentifier = SelectionIdentifier;
    LastSceneSourceNetwork = SourceNetwork;
    LastSceneNetworkRevision = SourceNetwork->NetworkRevision;
    LastSceneUVRevision = SourceNetwork->UVRevision;
    LastSceneShadingRevision = SourceNetwork->ShadingRevision;
    LastSceneObjectTitle = ResolvedTitle;
}

void UVWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
    Session.AttachContentBrowserPanel(TargetPanel);
    if (TargetPanel == nullptr)
    {
        return;
    }

    // UV workspace locks the drawer down to Colours + Studio MatCap Materials
    TargetPanel->ConfigureWorkspaceDomain(WorkspaceCategory::UV);
    TargetPanel->ConfigureColourMatCapLock(true);
    (void)TargetPanel->ActivateCategory(ContentCategory::Colours);
    TargetPanel->AssignContentActivationCallback(
        [this](const ContentRepositoryEntry& Entry)
        {
            using GeometrySpace::SampleAssetPreset;
            if (Entry.IndexHeader.MatCapPresetMarker != 0u)
            {
                Session.ApplyMatCapToActiveSelection(Entry.IndexHeader.MatCapSlotOrdinal, true);
                return;
            }
            if (Entry.DisplayTitle == "Controlled Integrator")
            {
                Session.LoadSamplePreset(SampleAssetPreset::ControlledIntegrator);
            }
            else if (Entry.DisplayTitle == "Aero Coupe GT")
            {
                Session.LoadSamplePreset(SampleAssetPreset::AeroCoupeGT);
            }
            else if (Entry.DisplayTitle == "Tactical Crate")
            {
                Session.LoadSamplePreset(SampleAssetPreset::TacticalCrate);
            }
            else if (Entry.DisplayTitle == "Armored Bust")
            {
                Session.LoadSamplePreset(SampleAssetPreset::ArmoredBust);
            }
            else if (Entry.DisplayTitle == "UDIM Arch Kit")
            {
                Session.LoadSamplePreset(SampleAssetPreset::UDIMArchKit);
            }
        });

    TargetPanel->ClearColourSlots();
    TargetPanel->ClearMatCapSlots();
    TargetPanel->RegisterColourSlot(ColourSlotRegistration{
        "uv.priority_layer.tint",
        "Active UV Priority Layer Tint",
        Rectangle2D{ 16.0f, 96.0f, 260.0f, 44.0f },
        nullptr,
        [this](ColorRgba AssignedRgba, const ColourSwatchEntry&)
        {
            Session.AssignSelectedLayerTint(
                {
                    static_cast<float>(AssignedRgba.Red) / 255.0f,
                    static_cast<float>(AssignedRgba.Green) / 255.0f,
                    static_cast<float>(AssignedRgba.Blue) / 255.0f,
                },
                true);
        },
    });
    TargetPanel->RegisterMatCapSlot(MatCapSlotRegistration{
        "uv.shading.matcap_grid",
        "Inspector MatCap Material",
        Rectangle2D{ 1500.0f, 340.0f, 260.0f, 88.0f },
        [this](uint8_t SlotOrdinal, const ContentRepositoryEntry&)
        {
            Session.ApplyMatCapToActiveSelection(SlotOrdinal, true);
        },
    });
    TargetPanel->RegisterMatCapSlot(MatCapSlotRegistration{
        "uv.viewport3d.surface",
        "3D Viewport Surface MatCap",
        Rectangle2D{ 380.0f, 96.0f, 520.0f, 420.0f },
        [this](uint8_t SlotOrdinal, const ContentRepositoryEntry&)
        {
            Session.ApplyMatCapToActiveSelection(SlotOrdinal, true);
        },
    });
    TargetPanel->FocusColourSlot("uv.priority_layer.tint");
}

#if FRONTIER_EDITOR_ENABLED
void UVWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

bool UVWorkspaceHost::IntakeExternalFileDrop(
    const std::filesystem::path& DroppedPath,
    std::string&                 OutDiagnostic)
{
    const std::string Ext = NormalizeLowerExt(DroppedPath);
    if (Ext == ".obj" || Ext == ".gltf")
    {
#if FRONTIER_EDITOR_ENABLED
        if (BoundBrowser != nullptr)
        {
            (void)BoundBrowser->IntakeExternalAssetDrop(DroppedPath);
        }
        else
#endif
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        return Session.ImportExternalGeometry(DroppedPath, OutDiagnostic);
    }

    if (Ext == ".uvspace")
    {
        if (!Session.LoadUVSpaceDocument(DroppedPath, OutDiagnostic))
        {
            return false;
        }
        ConfigureCentralSplitRatio(
            Session.WorkspaceConfig.InspectUVPreferences().CentralDockSplitRatioNormalized);
        return true;
    }

    if (Ext == ".png" || Ext == ".jpg" || Ext == ".jpeg" || Ext == ".tga" || Ext == ".hdr")
    {
#if FRONTIER_EDITOR_ENABLED
        if (BoundBrowser != nullptr)
        {
            (void)BoundBrowser->IntakeExternalAssetDrop(DroppedPath);
        }
        else
#endif
        if (BoundBrowserPanel != nullptr)
        {
            (void)BoundBrowserPanel->IntakeExternalAssetDrop(DroppedPath);
        }
        auto& TileCfg          = Session.AccessUDIMTileSetting(Session.ActiveUDIMNumber);
        TileCfg.BackdropPreset = GeometricRaster::UVBackdropPreset::TrimSheetAtlas;
        Session.FramebuffersDirty = true;
        Session.StatusBannerText  = "Applied Texture Backdrop Preview on Active UDIM";
        OutDiagnostic.clear();
        return true;
    }

    OutDiagnostic = "Unsupported UV Workspace drop extension: " + Ext;
    return false;
}

void UVWorkspaceHost::RegisterDockPanes(
    Components::HeadlessWorkspaceDockContainer& DockContainer,
    bool InitiallyVisible,
    bool IncludeFeatureSetPeers,
    float CentralSplitRatio,
    bool IncludeSidebarPanes)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    if (RegisteredDockContainer == &DockContainer && QueryDockPanesRegistered())
    {
        ConfigureDockPaneVisibility(DockContainer, InitiallyVisible);
        return;
    }

    RegisteredDockContainer = &DockContainer;
    OutlinerPaneToken       = {};
    Viewport2DPaneToken     = {};
    Viewport3DPaneToken     = {};
    InspectorPaneToken      = {};
    RegisteredTabCount      = 0u;
    SidebarPanesRegistered  = IncludeSidebarPanes;

    PaneDirectiveMask SidePaneDirectives = PaneDirectiveMask::StandardPaneDirectives;
    PaneDirectiveMask CentralPaneDirectives = PaneDirectiveMask::CentralViewportDirectives;
    if (!InitiallyVisible)
    {
        SidePaneDirectives    = SidePaneDirectives & ~PaneDirectiveMask::EnableInitialVisibility;
        CentralPaneDirectives = CentralPaneDirectives & ~PaneDirectiveMask::EnableInitialVisibility;
    }
    if (!IncludeSidebarPanes)
    {
        CentralPaneDirectives = CentralPaneDirectives & ~PaneDirectiveMask::EnableCrossWindowDocking;
    }

    // Standalone hosts own their sidebars; integrated editor mode reuses the editor's left/right pane slots.
    if (IncludeSidebarPanes)
    {
        OutlinerPaneToken = DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
            "Outliner",
            DockPlacementDirection::SplitLeft,
            0.19f,
            SidePaneDirectives,
            [this]() { PresentOutlinerSidebar(); },
        });
    }

    // Separate Central Viewports: dedicated 2D UV Canvas & dedicated 3D Surface Viewport.
    Viewport2DPaneToken = DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "2D UV",
        DockPlacementDirection::CenterTabGroup,
        0.50f,
        CentralPaneDirectives,
        [this]() { ViewportHost2D.PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor); },
    });
    ++RegisteredTabCount;

    const float DefaultSplitRatio =
        (ActiveEngineConfig.QueryLaunchMode() == Configuration::HostLaunchMode::FeatureSet) ? 0.42f : 0.50f;
    const float PreferredSplitRatio = Session.WorkspaceConfig.InspectUVPreferences().CentralDockSplitRatioNormalized;
    const float RequestedSplitRatio = std::isfinite(CentralSplitRatio) && CentralSplitRatio >= 0.0f
        ? CentralSplitRatio
        : PreferredSplitRatio;
    const float RightSplitRatio = std::isfinite(RequestedSplitRatio)
        ? std::clamp(RequestedSplitRatio, 0.10f, 0.85f)
        : DefaultSplitRatio;
    Session.WorkspaceConfig.AccessUVPreferences().CentralDockSplitRatioNormalized = RightSplitRatio;
    Viewport3DPaneToken = DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "3D Surface",
        DockPlacementDirection::CenterSplitRight,
        RightSplitRatio,
        CentralPaneDirectives,
        [this]() { ViewportHost3D.PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor); },
        [this](float SplitRatio) { ConfigureCentralSplitRatio(SplitRatio); },
    });
    ++RegisteredTabCount;

    if (IncludeFeatureSetPeers && ActiveEngineConfig.QueryLaunchMode() == Configuration::HostLaunchMode::FeatureSet)
    {
        const char* PeerWorkspaces[4] = {
            "Geometry",
            "Texture",
            "Material",
            "Simulate",
        };
        for (const char* PeerTitle : PeerWorkspaces)
        {
            (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
                PeerTitle,
                DockPlacementDirection::CenterTabGroup,
                0.50f,
                CentralPaneDirectives,
                [PeerTitle]()
                {
                    ImGui::TextUnformatted(PeerTitle);
                },
            });
            ++RegisteredTabCount;
        }
    }

    if (IncludeSidebarPanes)
    {
        InspectorPaneToken = DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
            "Inspector",
            DockPlacementDirection::SplitRight,
            0.24f,
            SidePaneDirectives,
            [this]() { PresentInspectorSidebar(); },
        });
    }
}

void UVWorkspaceHost::ConfigureDockPaneVisibility(
    Components::HeadlessWorkspaceDockContainer& DockContainer,
    bool Visible) noexcept
{
    if (RegisteredDockContainer != &DockContainer)
    {
        return;
    }
    DockContainer.TogglePaneVisibility(Viewport2DPaneToken, Visible);
    DockContainer.TogglePaneVisibility(Viewport3DPaneToken, Visible);
    if (SidebarPanesRegistered)
    {
        DockContainer.TogglePaneVisibility(OutlinerPaneToken, Visible);
        DockContainer.TogglePaneVisibility(InspectorPaneToken, Visible);
    }
}

float UVWorkspaceHost::QueryCentralSplitRatio() const noexcept
{
    if (!QueryDockPanesRegistered())
    {
        return Session.WorkspaceConfig.InspectUVPreferences().CentralDockSplitRatioNormalized;
    }
    return RegisteredDockContainer->InspectPane(Viewport3DPaneToken).SplitRatio;
}

void UVWorkspaceHost::ConfigureCentralSplitRatio(float SplitRatio) noexcept
{
    if (!std::isfinite(SplitRatio))
    {
        return;
    }

    const float ClampedSplitRatio = std::clamp(SplitRatio, 0.10f, 0.85f);
    Session.WorkspaceConfig.AccessUVPreferences().CentralDockSplitRatioNormalized = ClampedSplitRatio;
    if (QueryDockPanesRegistered())
    {
        RegisteredDockContainer->ConfigurePaneSplitRatio(Viewport3DPaneToken, ClampedSplitRatio);
    }
}

bool UVWorkspaceHost::RenderSharedViewport(
    PixelSpace& Surface,
    Rectangle2D Bounds,
    const PaneInputReading& Input,
    double DeltaSeconds,
    Point2D PhysicalScreenOrigin,
    float ScaleFactor,
    bool& OutPointerCaptureActive)
{
    OutPointerCaptureActive = false;
    if (Bounds.Width <= 24.0f || Bounds.Height <= 24.0f)
    {
        return true;
    }

    const float SafeScale = std::clamp(std::isfinite(ScaleFactor) ? ScaleFactor : 1.0f, 0.25f, 4.0f);
    const float Gap = 2.0f;
    const float UsableWidth = std::max(2.0f, Bounds.Width - Gap);
    const float StoredRightSplitRatio = Session.WorkspaceConfig.InspectUVPreferences().CentralDockSplitRatioNormalized;
    const float RightSplitRatio = std::clamp(
        std::isfinite(StoredRightSplitRatio) ? StoredRightSplitRatio : 0.50f,
        0.10f,
        0.85f);
    float SplitX = Bounds.X + UsableWidth * (1.0f - RightSplitRatio);
    const Rectangle2D DividerHitBounds{ SplitX - 5.0f, Bounds.Y, Gap + 10.0f, Bounds.Height };
    const Point2D Cursor{ Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    if (Input.PrimaryPointer.Pressed && DividerHitBounds.Contains(Cursor))
    {
        SharedViewportDividerDragging = true;
    }
    if (SharedViewportDividerDragging && (Input.PrimaryPointer.Down || Input.PrimaryPointer.Pressed))
    {
        ConfigureCentralSplitRatio(1.0f - (Cursor.X - Bounds.X) / UsableWidth);
    }
    else if (SharedViewportDividerDragging && (Input.PrimaryPointer.Released || !Input.PrimaryPointer.Down))
    {
        SharedViewportDividerDragging = false;
    }

    const float UpdatedStoredRightSplitRatio = Session.WorkspaceConfig.InspectUVPreferences().CentralDockSplitRatioNormalized;
    const float CurrentRightSplitRatio = std::clamp(
        std::isfinite(UpdatedStoredRightSplitRatio) ? UpdatedStoredRightSplitRatio : 0.50f,
        0.10f,
        0.85f);
    SplitX = Bounds.X + UsableWidth * (1.0f - CurrentRightSplitRatio);
    const Rectangle2D LeftBounds{ Bounds.X, Bounds.Y, SplitX - Bounds.X, Bounds.Height };
    const Rectangle2D RightBounds{ SplitX + Gap, Bounds.Y, std::max(1.0f, Bounds.Right() - SplitX - Gap), Bounds.Height };
    Surface.FillRectangle(Bounds, ColorRgba{ 11u, 12u, 14u, 255u });

    PaneInputReading Input2D = Input;
    PaneInputReading Input3D = Input;
    if (LeftBounds.Contains(Cursor))
    {
        SharedKeyboardFocus2D = true;
    }
    else if (RightBounds.Contains(Cursor))
    {
        SharedKeyboardFocus2D = false;
    }
    Input2D.KeyboardFocused = Input.KeyboardFocused && SharedKeyboardFocus2D;
    Input3D.KeyboardFocused = Input.KeyboardFocused && !SharedKeyboardFocus2D;

    const bool Capture2D = ViewportHost2D.QueryPointerCaptureActive();
    const bool Capture3D = ViewportHost3D.QueryPointerCaptureActive();
    auto SuppressViewportPointer = [](PaneInputReading& PaneInput)
    {
        WorkspaceAppearance::SuppressPanePointerInput(PaneInput);
        PaneInput.PointerDeltaX = 0.0f;
        PaneInput.PointerDeltaY = 0.0f;
    };
    auto SuppressUncapturedPointerOutside = [&](PaneInputReading& PaneInput, Rectangle2D PaneBounds, bool Captured)
    {
        if (!PaneBounds.Contains(Cursor) && !Captured)
        {
            SuppressViewportPointer(PaneInput);
        }
    };

    if (SharedViewportDividerDragging)
    {
        SuppressViewportPointer(Input2D);
        SuppressViewportPointer(Input3D);
    }
    else
    {
        SuppressUncapturedPointerOutside(Input2D, LeftBounds, Capture2D);
        SuppressUncapturedPointerOutside(Input3D, RightBounds, Capture3D);
        if (ContentBrowserPanel* Browser = Session.QueryBrowserPanel())
        {
            const Point2D PhysicalCursor{
                PhysicalScreenOrigin.X + Input.PrimaryPointer.X * SafeScale,
                PhysicalScreenOrigin.Y + Input.PrimaryPointer.Y * SafeScale,
            };
            if (Browser->QueryBlocksPointerAt(PhysicalCursor))
            {
                if (!Capture2D)
                {
                    SuppressViewportPointer(Input2D);
                }
                if (!Capture3D)
                {
                    SuppressViewportPointer(Input3D);
                }
            }
        }
    }

    ViewportHost2D.ConfigureEmbeddedPresentationTransform(PhysicalScreenOrigin, SafeScale);
    ViewportHost3D.ConfigureEmbeddedPresentationTransform(PhysicalScreenOrigin, SafeScale);
    ViewportHost2D.Render(Surface, LeftBounds, Input2D, DeltaSeconds);
    ViewportHost3D.Render(Surface, RightBounds, Input3D, DeltaSeconds);

    Surface.FillRectangle({ SplitX, Bounds.Y, Gap, Bounds.Height }, ColorRgba{ 20u, 21u, 24u, 255u });
    Surface.StrokeLine(
        { SplitX + Gap * 0.5f, Bounds.Y + 8.0f },
        { SplitX + Gap * 0.5f, Bounds.Bottom() - 8.0f },
        ColorRgba{ 98u, 104u, 115u, static_cast<uint8_t>(SharedViewportDividerDragging ? 210u : 90u) },
        SharedViewportDividerDragging ? 2.0f : 1.0f);
    ViewportHost3D.RegisterContentBrowserViewportTargets();

    OutPointerCaptureActive = SharedViewportDividerDragging ||
        ViewportHost2D.QueryPointerCaptureActive() || ViewportHost3D.QueryPointerCaptureActive();
    return true;
}

void UVWorkspaceHost::PresentSidebarContextControl()
{
    if (SceneOutliner == nullptr || SceneInspector == nullptr)
    {
        SidebarMode = UVWorkspaceSidebarMode::UV;
        return;
    }

    const float  SafeScale = std::max(0.25f, PresentationScaleFactor);
    const ImVec2 Available = ImGui::GetContentRegionAvail();
    const float  Width     = std::max(80.0f, Available.x);
    constexpr float Height = 30.0f;

    ImGui::SetCursorPosY(ImGui::GetCursorPosY() + 3.0f);
    const ImVec2 BarScreen = ImGui::GetCursorScreenPos();
    ImGui::InvisibleButton("##UVWorkspaceSidebarMode", ImVec2(Width, Height));

    PixelSpace Surface(ImGui::GetWindowDrawList(), { BarScreen.x, BarScreen.y }, SafeScale);
    const Rectangle2D BarBounds{ 0.0f, 0.0f, Width / SafeScale, Height / SafeScale };
    const Rectangle2D ScreenBounds{ BarScreen.x, BarScreen.y, Width, Height };
    const PaneInputReading Input = WorkspaceAppearance::CaptureImGuiPaneInput(ScreenBounds, SafeScale);
    static constexpr std::array<const char*, 2u> SidebarLabels {{ "UV", "Scene" }};
    const uint32_t ActiveIndex = (SidebarMode == UVWorkspaceSidebarMode::Scene) ? 1u : 0u;
    uint32_t       SelectedIndex = ActiveIndex;

    if (CapsuleButton::ConstructSegmented(
            Surface,
            BarBounds,
            SidebarLabels.data(),
            static_cast<uint32_t>(SidebarLabels.size()),
            ActiveIndex,
            Input.PrimaryPointer,
            SelectedIndex).Clicked)
    {
        ConfigureSidebarMode(SelectedIndex == 1u ? UVWorkspaceSidebarMode::Scene : UVWorkspaceSidebarMode::UV);
    }
    ImGui::SetCursorPosY(ImGui::GetCursorPosY() + 3.0f);
}

void UVWorkspaceHost::PresentOutlinerSidebar()
{
    if (ImGui::GetCurrentContext() == nullptr)
    {
        return;
    }
    PresentSidebarContextControl();
    if (SidebarMode == UVWorkspaceSidebarMode::Scene && SceneOutliner != nullptr)
    {
        SceneOutliner->PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor);
    }
    else
    {
        Outliner.PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor);
    }
}

void UVWorkspaceHost::PresentInspectorSidebar()
{
    if (ImGui::GetCurrentContext() == nullptr)
    {
        return;
    }
    if (SidebarMode == UVWorkspaceSidebarMode::Scene && SceneInspector != nullptr)
    {
        SceneInspector->PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor);
    }
    else
    {
        Inspector.PresentInImGuiPane(PresentationDeltaSeconds, PresentationScaleFactor);
    }
}

} // namespace Frontier::Workspaces
