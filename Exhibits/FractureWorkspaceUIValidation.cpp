/*============================================================================================================================================
                                                    FRACTUREWORKSPACEUIVALIDATION.CPP
============================================================================================================================================*/
// 🧩 End-to-end UI validation & 1440x900 visual snapshot suite for Port-8091 Project Zero Fracture Editor

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Appearance/ThemeRepository.h"
#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Controls/ControlAppearance.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceHost.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>

#include <cmath>
#include <cstdio>
#include <filesystem>

namespace
{

using namespace Frontier;
using namespace Frontier::Workspaces::Fracture;
using Frontier::Components::RgbaColor8;
using Frontier::Exhibits::ResolveRepositoryRootPath;
using Frontier::Exhibits::SoftwareRasterCanvas;

bool VerifyCheck(bool Condition, const char* Message) noexcept
{
    if (!Condition)
    {
        std::fprintf(stderr, "[FractureWorkspaceUIValidation] FAILED: %s\n", Message);
        return false;
    }
    return true;
}

} // namespace

int main()
{
    constexpr uint32_t CanvasW = 1440u;
    constexpr uint32_t CanvasH = 900u;

    ImGuiContext* Gui = ImGui::CreateContext();
    ImGui::SetCurrentContext(Gui);
    ImGuiIO& Io = ImGui::GetIO();
    Io.IniFilename = nullptr;

    const std::filesystem::path RepoRoot = ResolveRepositoryRootPath();
    TypographyRepository Typefaces {};
    const uint32_t TypefaceGroups = Typefaces.LoadRepository(RepoRoot / "EngineContent/FontsArchives");
    if (TypefaceGroups == 0u)
    {
        std::fprintf(stderr, "[FractureWorkspaceUIValidation] Font archive unavailable; using ImGui's built-in font for the headless exhibit.\n");
    }
    TypographyRepository::AssignCurrent(&Typefaces);
    if (ImFont* DefaultFace = Typefaces.QueryFont(0u, FontWeightClass::Regular))
    {
        Io.FontDefault = DefaultFace;
    }
    unsigned char* FontPixels = nullptr;
    int FontW = 0, FontH = 0;
    Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &FontW, &FontH);

    ThemeRepository Theme {};
    Theme.ConfigureTheme(ThemePreset::Dark);
    Theme.ConfigureAccent(AccentPreset::Blue);
    ControlAppearance::ConfigureTheme(Theme);

    ContentBrowserPanel Browser {};
    Browser.AttachThemeRepository(&Theme);
    Browser.ConfigureWorkspaceDomain(WorkspaceCategory::Fracture);
    Browser.ConfigureShelfExtent(ContentShelfExtent::Closed, true);

    FractureWorkspaceHost Workspace {};
    Workspace.AttachContentBrowserPanel(&Browser);

    const Rectangle2D WindowBounds { 0.0f, 0.0f, static_cast<float>(CanvasW), static_cast<float>(CanvasH) };
    const std::filesystem::path OutDir = RepoRoot / "Exhibits/Images/Fracture/CppUI";
    std::filesystem::create_directories(OutDir);

    auto RenderStep = [&](const ContentBrowserPointerInput& Input) {
        Io.DisplaySize = ImVec2(static_cast<float>(CanvasW), static_cast<float>(CanvasH));
        Io.DeltaTime   = 1.0f / 60.0f;
        ImGui::NewFrame();
        PixelSpace Canvas(ImGui::GetForegroundDrawList(), { 0.0f, 0.0f }, 1.0f);
        Workspace.RenderStudio(Canvas, WindowBounds, Input, 1.0 / 60.0);
        ImGui::Render();
    };

    auto SavePng = [&](const char* FileName) -> bool {
        SoftwareRasterCanvas Raster(CanvasW, CanvasH, RgbaColor8 { 9u, 9u, 9u, 255u });
        Raster.RasterizeImGuiBatches(ImGui::GetDrawData());
        return VerifyCheck(Raster.WritePngFile(OutDir / FileName), FileName);
    };

    ContentBrowserPointerInput Idle {};

    // 1. Default Port-8091 Edit Torus (Material shading, 3-dock Project Zero layout)
    for (int W = 0; W < 3; ++W) RenderStep(Idle);
    if (!VerifyCheck(Workspace.InspectSession().HasFractured, "Default primitive fractured"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    if (!VerifyCheck(Workspace.InspectSession().LastDrawnTriangles > 40u, "Viewport rendered 3D shards"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    if (!SavePng("FractureWorkspace_EditTorus.png"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }

    // 2. Energy Heatmap + Energy LOG Legend + Diagnostics 4-Channel Overlay
    Workspace.AccessSession().RenderOptions.RenderMode    = FractureRenderViewMode::Energy;
    Workspace.AccessSession().DiagnosticsSession.Visible  = true;
    Workspace.AccessSession().RenderOptions.ExplodeFactor = 0.25f;
    RenderStep(Idle);
    if (!SavePng("FractureWorkspace_EnergyDiag.png"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }

    // 3. Material OpenPBR Shading + Explode + Granite Interior Dual-Material
    Workspace.AccessSession().DiagnosticsSession.Visible  = false;
    Workspace.AccessSession().RenderOptions.RenderMode    = FractureRenderViewMode::StudioOpenPBR;
    Workspace.AccessSession().RenderOptions.ExplodeFactor = 0.18f;
    Workspace.AccessSession().MaterialId                  = "granite";
    Workspace.AccessSession().RebuildFracturePartition();
    RenderStep(Idle);
    if (!SavePng("FractureWorkspace_MaterialOpenPBR.png"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }

    // 4. JoltPhysics Simulate Mode (CollisionMesh exact compound shards) + Cells Mode + 60px Timeline + Kinetic Hero Curve
    Workspace.AccessSession().MaterialId                  = "concrete";
    Workspace.AccessSession().CollisionShapeMode          = Frontier::SimulationSpace::PhysicsSpace::FractureCollisionShapeMode::CollisionMesh;
    Workspace.AccessSession().RenderOptions.ExplodeFactor = 0.0f;
    Workspace.AccessSession().RebuildFracturePartition();
    Workspace.AccessSession().RenderOptions.RenderMode    = FractureRenderViewMode::Cells;
    Workspace.AccessSession().TransitionExecutionPhase(ExecutionStripPhase::Simulate);
    for (int F = 0; F < 28; ++F) RenderStep(Idle);
    if (!VerifyCheck(Workspace.InspectSession().HasSimulatedData, "JoltPhysics simulation active"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    const auto SimTel = Workspace.InspectSession().SimRunner.InspectTelemetry();
    if (!VerifyCheck(SimTel.CompletedSteps > 0ull, "Jolt stepped frames") ||
        !VerifyCheck(SimTel.CollisionMode == Frontier::SimulationSpace::PhysicsSpace::FractureCollisionShapeMode::CollisionMesh, "CollisionMesh mode active") ||
        !VerifyCheck(SimTel.TotalSubShapes > SimTel.FragmentCount, "Torus shards rejoined across seams into compound sub-shapes"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    if (!SavePng("FractureWorkspace_SimTorus.png"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }

    // 5. Debug Dropdown + 3D Collision Shape Debug Overlay (Exact CollisionMesh sub-hulls + Ground collider)
    Workspace.AccessSession().RenderOptions.RenderMode          = FractureRenderViewMode::StudioOpenPBR;
    Workspace.AccessSession().RenderOptions.ShowCollisionShapes = true;
    Workspace.AccessSession().DebugDropdownOpen                 = true;
    RenderStep(Idle);
    if (!SavePng("FractureWorkspace_CollisionDebug.png"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    Workspace.AccessSession().DebugDropdownOpen                 = false;

    // Verify ConvexHull collision mode + debug overlay also loads & steps cleanly
    Workspace.AccessSession().CollisionShapeMode = Frontier::SimulationSpace::PhysicsSpace::FractureCollisionShapeMode::ConvexHull;
    Workspace.AccessSession().TransitionExecutionPhase(ExecutionStripPhase::Edit);
    Workspace.AccessSession().RebuildFracturePartition();
    Workspace.AccessSession().TransitionExecutionPhase(ExecutionStripPhase::Simulate);
    RenderStep(Idle);
    if (!VerifyCheck(Workspace.InspectSession().SimRunner.InspectTelemetry().CollisionMode == Frontier::SimulationSpace::PhysicsSpace::FractureCollisionShapeMode::ConvexHull, "ConvexHull mode active"))
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }
    Workspace.AccessSession().RenderOptions.ShowCollisionShapes = false;

    // Verify all 6 fracture solvers on Torus produce watertight organic fragments
    Workspace.AccessSession().TransitionExecutionPhase(ExecutionStripPhase::Edit);
    for (uint32_t S = 0u; S < 6u; ++S)
    {
        Workspace.AccessSession().ApplySolverMethod(static_cast<Frontier::GeometrySpace::Fracture::FractureSolverMethod>(S));
        if (!VerifyCheck(Workspace.InspectSession().PartitionResult.Fragments.size() >= 4u, "Torus solver produced fragments") ||
            !VerifyCheck(Workspace.InspectSession().PartitionResult.Receipt.WatertightManifold, "Torus solver watertight conservation"))
        {
            ImGui::DestroyContext(Gui);
            return 1;
        }
    }

    // Verify all 9 analytical primitives switch cleanly with watertight conservation
    Workspace.AccessSession().TransitionExecutionPhase(ExecutionStripPhase::Edit);
    for (uint32_t P = 0u; P < FractureWorkspaceSession::PrimitiveCount; ++P)
    {
        Workspace.AccessSession().ApplyPrimitiveShape(static_cast<FractureIcons::PrimitiveShapeId>(P));
        if (!VerifyCheck(Workspace.InspectSession().PartitionResult.Receipt.WatertightManifold, "Primitive watertight conservation"))
        {
            ImGui::DestroyContext(Gui);
            return 1;
        }
        if (!VerifyCheck(Workspace.InspectSession().PartitionResult.Fragments.size() >= 4u, "Primitive produced fragments"))
        {
            ImGui::DestroyContext(Gui);
            return 1;
        }
    }

    // Shared viewport contract used by EditorLifecycle: render, wheel/orbit/pan navigation,
    // pointer capture, and cache invalidation all operate on the same Fracture session camera.
    auto& SharedSession = Workspace.AccessSession();
    auto& SharedViewport = Workspace.AccessViewport();
    bool SharedViewportChecks = true;

    const bool SavedExternalSource = SharedSession.UsesExternalSourceNetwork;
    const auto SavedSourceCentroid = SharedSession.SourceWorldCentroidM;
    const auto SavedWorldOffset = SharedSession.RenderOptions.SolidWorldOffsetM;
    const auto SavedCameraTarget = SharedSession.Camera.TargetWorld;
    const float SavedCameraDistance = SharedSession.Camera.DistanceM;
    const float SavedCameraYaw = SharedSession.Camera.YawRadians;
    const float SavedCameraPitch = SharedSession.Camera.PitchRadians;
    const float SavedCameraFov = SharedSession.Camera.VerticalFovDeg;
    SharedSession.UsesExternalSourceNetwork = true;
    SharedSession.SourceWorldCentroidM = { 10.0f, 20.0f, 30.0f };
    SharedSession.RenderOptions.SolidWorldOffsetM = { 1.0f, 2.0f, 3.0f };
    SharedSession.SynchronizeCameraFromScene({ 14.0f, 16.0f, 38.0f }, { 12.0f, 17.0f, 35.0f }, 1.0f);
    SharedViewportChecks &= VerifyCheck(
        SharedSession.Camera.TargetWorld.X == 3.0f &&
            SharedSession.Camera.TargetWorld.Y == -1.0f &&
            SharedSession.Camera.TargetWorld.Z == 8.0f &&
            std::fabs(SharedSession.Camera.DistanceM - std::sqrt(14.0f)) < 1.0e-4f &&
            SharedSession.Camera.VerticalFovDeg > 57.0f && SharedSession.Camera.VerticalFovDeg < 58.0f,
        "Scene camera synchronizes into the rebased Fracture viewport");
    SharedSession.UsesExternalSourceNetwork = SavedExternalSource;
    SharedSession.SourceWorldCentroidM = SavedSourceCentroid;
    SharedSession.RenderOptions.SolidWorldOffsetM = SavedWorldOffset;
    SharedSession.Camera.TargetWorld = SavedCameraTarget;
    SharedSession.Camera.DistanceM = SavedCameraDistance;
    SharedSession.Camera.YawRadians = SavedCameraYaw;
    SharedSession.Camera.PitchRadians = SavedCameraPitch;
    SharedSession.Camera.VerticalFovDeg = SavedCameraFov;

    const uint64_t BaseSignature = SharedSession.ComputeViewportRenderSignature();
    SharedSession.Camera.TargetWorld.X += 0.25f;
    const uint64_t TargetSignature = SharedSession.ComputeViewportRenderSignature();
    SharedSession.Camera.TargetWorld.X -= 0.25f;
    SharedSession.Camera.VerticalFovDeg += 5.0f;
    const uint64_t FovSignature = SharedSession.ComputeViewportRenderSignature();
    SharedSession.Camera.VerticalFovDeg -= 5.0f;
    SharedSession.RenderOptions.SolidWorldOffsetM.X += 0.25f;
    const uint64_t OffsetSignature = SharedSession.ComputeViewportRenderSignature();
    SharedSession.RenderOptions.SolidWorldOffsetM.X -= 0.25f;
    SharedViewportChecks &= VerifyCheck(
        BaseSignature != TargetSignature && BaseSignature != FovSignature && BaseSignature != OffsetSignature,
        "Fracture render signature tracks orbit target, FOV, and solid world offset");

    Io.DisplaySize = ImVec2(static_cast<float>(CanvasW), static_cast<float>(CanvasH));
    Io.DeltaTime = 1.0f / 60.0f;
    ImGui::NewFrame();
    PixelSpace SharedSurface(ImGui::GetForegroundDrawList(), { 0.0f, 0.0f }, 1.0f);
    const Rectangle2D SharedBounds{ 0.0f, 0.0f, 320.0f, 240.0f };
    PaneInputReading SharedInput{};
    SharedInput.PrimaryPointer.X = SharedBounds.Center().X;
    SharedInput.PrimaryPointer.Y = SharedBounds.Center().Y;
    bool SharedPointerCaptureActive = false;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            !SharedPointerCaptureActive && SharedSession.LastDrawnTriangles > 0u,
        "Shared viewport renders the active Fracture session without capturing an idle pointer");

    const float DistanceBeforeWheel = SharedSession.Camera.DistanceM;
    SharedInput.WheelDeltaY = 1.0f;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            SharedSession.Camera.DistanceM < DistanceBeforeWheel,
        "Shared viewport wheel input zooms the Fracture camera");

    SharedInput = {};
    SharedInput.PrimaryPointer.X = SharedBounds.Center().X;
    SharedInput.PrimaryPointer.Y = SharedBounds.Center().Y;
    SharedInput.PrimaryPointer.Pressed = true;
    SharedInput.PrimaryPointer.Down = true;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            SharedPointerCaptureActive && SharedViewport.QueryDragCaptureActive(),
        "Shared viewport captures an orbit drag");

    SharedInput.PrimaryPointer.X += 18.0f;
    SharedInput.PrimaryPointer.Y += 7.0f;
    SharedInput.PrimaryPointer.Pressed = false;
    const float YawBeforeOrbit = SharedSession.Camera.YawRadians;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            SharedSession.Camera.YawRadians != YawBeforeOrbit,
        "Shared viewport drag orbits the Fracture camera");

    SharedInput.PrimaryPointer.Down = false;
    SharedInput.PrimaryPointer.Released = true;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            !SharedPointerCaptureActive,
        "Shared viewport releases the orbit pointer capture");

    SharedInput = {};
    SharedInput.PrimaryPointer.X = SharedBounds.Center().X;
    SharedInput.PrimaryPointer.Y = SharedBounds.Center().Y;
    SharedInput.SecondaryPressed = true;
    SharedInput.SecondaryDown = true;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            SharedPointerCaptureActive,
        "Shared viewport captures a secondary-button pan");

    const auto TargetBeforePan = SharedSession.Camera.TargetWorld;
    SharedInput.PrimaryPointer.X += 16.0f;
    SharedInput.PrimaryPointer.Y += 9.0f;
    SharedInput.SecondaryPressed = false;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            (SharedSession.Camera.TargetWorld.X != TargetBeforePan.X ||
             SharedSession.Camera.TargetWorld.Y != TargetBeforePan.Y ||
             SharedSession.Camera.TargetWorld.Z != TargetBeforePan.Z),
        "Shared viewport pan moves the Fracture camera target");

    SharedInput.SecondaryDown = false;
    SharedInput.SecondaryReleased = true;
    SharedViewportChecks &= VerifyCheck(
        SharedViewport.RenderSharedCanvas(
            SharedSurface, SharedBounds, SharedSession, SharedInput, 1.0f, SharedPointerCaptureActive) &&
            !SharedPointerCaptureActive,
        "Shared viewport releases the pan pointer capture");

    const float DistanceBeforeDirective = SharedSession.Camera.DistanceM;
    SharedViewport.ApplySharedViewportDirective(ViewportNavigationDirective::ZoomIn, SharedSession);
    SharedViewportChecks &= VerifyCheck(
        SharedSession.Camera.DistanceM < DistanceBeforeDirective,
        "Shared viewport toolbar zoom directive reaches the Fracture camera");
    SharedViewport.ApplySharedViewportDirective(ViewportNavigationDirective::FitView, SharedSession);
    ImGui::Render();

    if (!SharedViewportChecks)
    {
        ImGui::DestroyContext(Gui);
        return 1;
    }

    ImGui::DestroyContext(Gui);
    std::printf("[FractureWorkspaceUIValidation] ALL CHECKS PASSED (5 PNG snapshots, 9 primitives, and shared viewport interaction verified).\n");
    return 0;
}
