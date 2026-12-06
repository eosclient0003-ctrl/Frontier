/*============================================================================================================================================
                                                         SCENELAYERTYPES.H
============================================================================================================================================*/
// 🧩 Persistent typed Scene layer identity, workspace association, and layer-filter preferences

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include <cstdint>
#include <string>
#include <vector>

namespace Frontier::World
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct SceneWorkspaceToken
{
    uint64_t Identifier = 0u; // [id] - Persistent workspace identity; zero is invalid

    [[nodiscard]] constexpr bool Valid() const noexcept { return Identifier != 0u; }
    [[nodiscard]] constexpr bool operator==(const SceneWorkspaceToken&) const noexcept = default;
};

struct SceneLayerToken
{
    uint64_t Identifier = 0u; // [id] - Persistent Scene layer identity; zero is unassigned

    [[nodiscard]] constexpr bool Valid() const noexcept { return Identifier != 0u; }
    [[nodiscard]] constexpr bool operator==(const SceneLayerToken&) const noexcept = default;
};

inline constexpr SceneWorkspaceToken DefaultSceneWorkspaceToken{ 1u };

enum class SceneLayerFilterMode : uint8_t
{
    AllLayers     = 0u, // [-] - Do not filter rows by Scene layer
    ActiveLayer   = 1u, // [-] - Show rows assigned to the active Scene layer
    EnabledLayers = 2u, // [-] - Show rows assigned to the enabled Scene layer set
};

struct SceneLayerDescriptor
{
    SceneLayerToken     Token          {};                        // [id] - Stable Scene layer identity
    SceneWorkspaceToken WorkspaceToken = DefaultSceneWorkspaceToken; // [id] - Owning Scene workspace identity
    std::string         Title          {};                        // [-]  - User-visible Scene layer title
    uint32_t            TintRgba       = 0xA2B87CFFu;              // [RRGGBBAA] - Layer icon tint
};

struct SceneLayerFilterDescriptor
{
    SceneWorkspaceToken         WorkspaceToken     = DefaultSceneWorkspaceToken; // [id] - Filtered Scene workspace
    SceneLayerToken             ActiveLayerToken  {};                           // [id] - Layer used for assignment and single filtering
    std::vector<SceneLayerToken> EnabledLayerTokens {};                          // [count] - Multi-enabled layer union
    SceneLayerFilterMode        FilterMode        = SceneLayerFilterMode::AllLayers; // [-] - Active Scene layer filter mode
};

struct SceneLayerAssignment
{
    SceneWorkspaceToken WorkspaceToken = DefaultSceneWorkspaceToken; // [id] - Scene workspace owning the assignment
    std::string         StableIdentifier {};                        // [-] - Persistent Outliner object/group identity
    SceneLayerToken     LayerToken      {};                          // [id] - Typed Scene-layer membership
};

struct SceneHierarchyGroupDescriptor
{
    std::string StableIdentifier       {};                        // [-] - Persistent Outliner group row identity
    std::string ParentStableIdentifier {};                        // [-] - Optional parent group/object identity
    std::string Title                  {};                        // [-] - Group row title
    std::string Subtitle               {};                        // [-] - Group row summary
    std::string AuthorNotes            {};                        // [-] - Group inspector notes
    uint32_t    TintRgba               = 0xA2B87CFFu;              // [RRGGBBAA] - Group row accent tint
    bool        Expanded               = true;                    // [-] - Whether the group is expanded in the Outliner
};

} // namespace Frontier::World
