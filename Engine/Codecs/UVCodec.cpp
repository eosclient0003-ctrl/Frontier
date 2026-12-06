/*============================================================================================================================================
                                                                 UVCODEC.CPP
============================================================================================================================================*/
// 🧩 .UVSpace (.UDIM + .UVTile) encoder & decoder implementation

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Codecs/UVCodec.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace Frontier::Codecs
{

//------------------------------------------------------------------------------------------------------------------------
//                                                   UV CODEC OPERATIONS
//------------------------------------------------------------------------------------------------------------------------

SpaceContainerPayload UVEncoder::BuildPayload(
    const UVSpaceDocumentModel&        Model,
    const Workspaces::RevisionTracker* OptionalRevision)
{
    SpaceContainerPayload Payload{};
    Payload.SuffixCategory  = SpaceSuffixCategory::UVSpace;
    Payload.DocumentTitle      = Model.DocumentTitle;
    Payload.AuthoringWorkspace = "Frontier.UVSpaceWorkspace";

    toml::table UdimSpec;
    UdimSpec.insert_or_assign("GridColumns", static_cast<int64_t>(Model.GridColumns));
    UdimSpec.insert_or_assign("ReferenceScaleMeters", Model.ReferenceScaleMeters);
    UdimSpec.insert_or_assign("TileCount", static_cast<int64_t>(Model.Tiles.size()));
    Payload.DomainManifest.insert_or_assign(".UDIM", std::move(UdimSpec));

    toml::table ViewportLayout{};
    ViewportLayout.insert_or_assign("SplitRatioNormalized", static_cast<double>(Model.SplitRatioNormalized));
    ViewportLayout.insert_or_assign("CentralDockSplitRatioNormalized", static_cast<double>(Model.CentralDockSplitRatioNormalized));
    Payload.DomainManifest.insert_or_assign(".UVViewportLayout", std::move(ViewportLayout));

    if (Model.HasPriorityLayerAuthoringData)
    {
        toml::table LayerAuthoring{};
        LayerAuthoring.insert_or_assign("Version", static_cast<int64_t>(1));
        LayerAuthoring.insert_or_assign("NextLayerOrdinal", static_cast<int64_t>(Model.NextPriorityLayerOrdinal));
        LayerAuthoring.insert_or_assign("LayerCount", static_cast<int64_t>(Model.PriorityLayers.size()));
        toml::array LayerArray;
        for (const UVPriorityLayerDescriptor& Layer : Model.PriorityLayers)
        {
            toml::table LayerEntry;
            LayerEntry.insert_or_assign("LayerOrdinal", static_cast<int64_t>(Layer.LayerOrdinal));
            LayerEntry.insert_or_assign("LayerTitle", Layer.LayerTitle);
            LayerEntry.insert_or_assign("TargetSharePercent", static_cast<double>(Layer.TargetSharePercent));
            LayerEntry.insert_or_assign("TargetUDIMNumber", static_cast<int64_t>(Layer.TargetUDIMNumber));
            LayerEntry.insert_or_assign("PackingApplicable", Layer.PackingApplicable);
            toml::array TintRGB;
            TintRGB.push_back(static_cast<double>(Layer.LinearTintRGB[0]));
            TintRGB.push_back(static_cast<double>(Layer.LinearTintRGB[1]));
            TintRGB.push_back(static_cast<double>(Layer.LinearTintRGB[2]));
            LayerEntry.insert_or_assign("LinearTintRGB", std::move(TintRGB));
            LayerArray.push_back(std::move(LayerEntry));
        }
        LayerAuthoring.insert_or_assign("PriorityLayers", std::move(LayerArray));
        Payload.DomainManifest.insert_or_assign(".UVPriorityLayers", std::move(LayerAuthoring));

        if (!Model.FacePriorityLayerOrdinals.empty())
        {
            BinarySectionBlock AssignmentSection{};
            AssignmentSection.SectionIdentifier = "UVFacePriorityLayerOrdinals";
            AssignmentSection.SubFormatTag = ".UVLayerAssignment";
            AssignmentSection.PayloadBytes.resize(Model.FacePriorityLayerOrdinals.size() * sizeof(uint16_t));
            std::memcpy(
                AssignmentSection.PayloadBytes.data(),
                Model.FacePriorityLayerOrdinals.data(),
                AssignmentSection.PayloadBytes.size());
            Payload.BinarySections.push_back(std::move(AssignmentSection));
        }
    }

    if (!Model.Tiles.empty())
    {
        toml::array TileArray;
        for (const UVTileDescriptor& Tile : Model.Tiles)
        {
            const uint32_t CanonicalUdim = Tile.UDIMNumber >= 1001u ? Tile.UDIMNumber : ComputeUDIMNumber(Tile.TileU, Tile.TileV);
            toml::table    TileEntry;
            TileEntry.insert_or_assign("TileU", static_cast<int64_t>(Tile.TileU));
            TileEntry.insert_or_assign("TileV", static_cast<int64_t>(Tile.TileV));
            TileEntry.insert_or_assign("UDIMNumber", static_cast<int64_t>(CanonicalUdim));
            TileEntry.insert_or_assign("TexelDensityPxPerMeter", Tile.TexelDensityPxPerMeter);
            TileEntry.insert_or_assign("GutterPaddingPixels", Tile.GutterPaddingPixels);
            TileArray.push_back(std::move(TileEntry));
        }
        Payload.DomainManifest.insert_or_assign(".UVTile", std::move(TileArray));
    }

    if (!Model.ParameterizedUVPairs.empty())
    {
        BinarySectionBlock UVCoordinateSection{};
        UVCoordinateSection.SectionIdentifier = "UVTileCoordinates";
        UVCoordinateSection.SubFormatTag      = ".UVTile";
        const std::size_t ByteLength          = Model.ParameterizedUVPairs.size() * sizeof(float);
        UVCoordinateSection.PayloadBytes.resize(ByteLength);
        std::memcpy(UVCoordinateSection.PayloadBytes.data(), Model.ParameterizedUVPairs.data(), ByteLength);
        Payload.BinarySections.push_back(std::move(UVCoordinateSection));
    }

    if (OptionalRevision != nullptr)
    {
        RevisionEncoder::AttachRevisionSections(*OptionalRevision, Payload);
    }
    return Payload;
}

bool UVEncoder::EncodeToFile(
    const std::filesystem::path&       TargetPath,
    const UVSpaceDocumentModel&        Model,
    std::string&                       OutDiagnostic,
    const Workspaces::RevisionTracker* OptionalRevision)
{
    SpaceContainerPayload Payload = BuildPayload(Model, OptionalRevision);
    SpaceSuffixCategory   PathCat {};
    std::string           CanonExt {};
    std::string           IgnoreDiag {};
    if (SpaceContainerDecoder::ResolveSuffixCaseInsensitive(TargetPath.extension().string(), PathCat, CanonExt, IgnoreDiag) &&
        PathCat == SpaceSuffixCategory::SurfaceParameterSpace)
    {
        Payload.SuffixCategory = SpaceSuffixCategory::SurfaceParameterSpace;
    }
    return SpaceContainerEncoder::EncodeToFile(TargetPath, Payload, OutDiagnostic);
}

bool UVDecoder::ExtractModel(
    const SpaceContainerPayload& Payload,
    UVSpaceDocumentModel&        OutModel,
    std::string&                 OutDiagnostic,
    Workspaces::RevisionTracker* OptionalOutRevision)
{
    if (Payload.SuffixCategory != SpaceSuffixCategory::UVSpace &&
        Payload.SuffixCategory != SpaceSuffixCategory::SurfaceParameterSpace)
    {
        OutDiagnostic = "Expected .UVSpace or .SurfaceParameterSpace container category.";
        return false;
    }

    OutModel               = UVSpaceDocumentModel{};
    OutModel.DocumentTitle = Payload.DocumentTitle;
    if (const toml::table* UdimSpec = Payload.DomainManifest[".UDIM"].as_table())
    {
        OutModel.GridColumns          = static_cast<uint32_t>((*UdimSpec)["GridColumns"].value_or(int64_t{ 10 }));
        OutModel.ReferenceScaleMeters = (*UdimSpec)["ReferenceScaleMeters"].value_or(1.0);
    }
    if (const toml::table* Layout = Payload.DomainManifest[".UVViewportLayout"].as_table())
    {
        const double SplitRatio = (*Layout)["SplitRatioNormalized"].value_or(static_cast<double>(OutModel.SplitRatioNormalized));
        const double DockRatio  = (*Layout)["CentralDockSplitRatioNormalized"].value_or(static_cast<double>(OutModel.CentralDockSplitRatioNormalized));
        if (std::isfinite(SplitRatio))
        {
            OutModel.SplitRatioNormalized = std::clamp(static_cast<float>(SplitRatio), 0.15f, 0.85f);
        }
        if (std::isfinite(DockRatio))
        {
            OutModel.CentralDockSplitRatioNormalized = std::clamp(static_cast<float>(DockRatio), 0.10f, 0.85f);
        }
    }

    const toml::node* LayerAuthoringNode = Payload.DomainManifest.get(".UVPriorityLayers");
    if (LayerAuthoringNode != nullptr && LayerAuthoringNode->as_table() == nullptr)
    {
        OutDiagnostic = ".UVPriorityLayers must be a TOML table.";
        return false;
    }
    if (const toml::table* LayerAuthoring = LayerAuthoringNode != nullptr ? LayerAuthoringNode->as_table() : nullptr)
    {
        const int64_t AuthoringVersion = (*LayerAuthoring)["Version"].value_or(int64_t{ 1 });
        if (AuthoringVersion != 1)
        {
            OutDiagnostic = "Unsupported .UVPriorityLayers authoring version.";
            return false;
        }
        const int64_t NextOrdinal = (*LayerAuthoring)["NextLayerOrdinal"].value_or(int64_t{ 1 });
        if (NextOrdinal <= 0 || NextOrdinal > UINT16_MAX)
        {
            OutDiagnostic = "Invalid next priority-layer ordinal in .UVPriorityLayers.";
            return false;
        }
        OutModel.HasPriorityLayerAuthoringData = true;
        OutModel.NextPriorityLayerOrdinal = static_cast<uint16_t>(NextOrdinal);

        const int64_t DeclaredLayerCount = (*LayerAuthoring)["LayerCount"].value_or(int64_t{ -1 });
        const toml::array* LayerArray = (*LayerAuthoring)["PriorityLayers"].as_array();
        if (LayerArray == nullptr || DeclaredLayerCount < 0 ||
            static_cast<uint64_t>(DeclaredLayerCount) != static_cast<uint64_t>(LayerArray->size()))
        {
            OutDiagnostic = "Priority-layer count does not match .UVPriorityLayers manifest entries.";
            return false;
        }

        std::array<uint8_t, static_cast<std::size_t>(UINT16_MAX) + 1u> SeenOrdinals{};
        uint16_t HighestLayerOrdinal = 0u;
        {
            for (const toml::node& LayerNode : *LayerArray)
            {
                const toml::table* LayerEntry = LayerNode.as_table();
                if (LayerEntry == nullptr)
                {
                    OutDiagnostic = "Malformed priority-layer entry in .UVPriorityLayers.";
                    return false;
                }
                const int64_t Ordinal = (*LayerEntry)["LayerOrdinal"].value_or(int64_t{ 0 });
                const int64_t TargetUDIM = (*LayerEntry)["TargetUDIMNumber"].value_or(int64_t{ 0 });
                const double Share = (*LayerEntry)["TargetSharePercent"].value_or(25.0);
                if (Ordinal <= 0 || Ordinal >= UINT16_MAX || SeenOrdinals[static_cast<std::size_t>(Ordinal)] != 0u ||
                    TargetUDIM < 0 || TargetUDIM > UINT32_MAX || (TargetUDIM != 0 && TargetUDIM < 1001) ||
                    !std::isfinite(Share))
                {
                    OutDiagnostic = "Invalid priority-layer ordinal, share, or target UDIM in .UVPriorityLayers.";
                    return false;
                }
                SeenOrdinals[static_cast<std::size_t>(Ordinal)] = 1u;
                HighestLayerOrdinal = std::max(HighestLayerOrdinal, static_cast<uint16_t>(Ordinal));

                UVPriorityLayerDescriptor Layer{};
                Layer.LayerOrdinal = static_cast<uint16_t>(Ordinal);
                Layer.LayerTitle = (*LayerEntry)["LayerTitle"].value_or(std::string{});
                if (Layer.LayerTitle.empty())
                {
                    Layer.LayerTitle = "Layer " + std::to_string(Ordinal);
                }
                Layer.TargetSharePercent = std::clamp(static_cast<float>(Share), 0.0f, 100.0f);
                Layer.TargetUDIMNumber = static_cast<uint32_t>(TargetUDIM);
                Layer.PackingApplicable = (*LayerEntry)["PackingApplicable"].value_or(true);
                const toml::node* TintNode = LayerEntry->get("LinearTintRGB");
                if (TintNode != nullptr && TintNode->as_array() == nullptr)
                {
                    OutDiagnostic = "Priority-layer LinearTintRGB must be a TOML array.";
                    return false;
                }
                if (const toml::array* TintArray = TintNode != nullptr ? TintNode->as_array() : nullptr)
                {
                    if (TintArray->size() != 3u)
                    {
                        OutDiagnostic = "Priority-layer LinearTintRGB must contain exactly three channels.";
                        return false;
                    }
                    for (std::size_t Channel = 0u; Channel < 3u; ++Channel)
                    {
                        const double Tint = (*TintArray)[Channel].value_or(0.0);
                        if (!std::isfinite(Tint))
                        {
                            OutDiagnostic = "Priority-layer tint contains a non-finite channel.";
                            return false;
                        }
                        Layer.LinearTintRGB[Channel] = std::clamp(static_cast<float>(Tint), 0.0f, 1.0f);
                    }
                }
                OutModel.PriorityLayers.push_back(std::move(Layer));
            }
        }
        if (HighestLayerOrdinal < UINT16_MAX)
        {
            OutModel.NextPriorityLayerOrdinal = std::max<uint16_t>(
                OutModel.NextPriorityLayerOrdinal,
                static_cast<uint16_t>(HighestLayerOrdinal + 1u));
        }
    }

    if (const toml::array* TileArray = Payload.DomainManifest[".UVTile"].as_array())
    {
        for (const auto& TileRef : *TileArray)
        {
            if (const toml::table* TileEntry = TileRef.as_table())
            {
                UVTileDescriptor Tile{};
                Tile.TileU                  = static_cast<int32_t>((*TileEntry)["TileU"].value_or(int64_t{ 0 }));
                Tile.TileV                  = static_cast<int32_t>((*TileEntry)["TileV"].value_or(int64_t{ 0 }));
                Tile.UDIMNumber             = static_cast<uint32_t>((*TileEntry)["UDIMNumber"].value_or(
                    static_cast<int64_t>(UVEncoder::ComputeUDIMNumber(Tile.TileU, Tile.TileV))));
                Tile.TexelDensityPxPerMeter = (*TileEntry)["TexelDensityPxPerMeter"].value_or(512.0);
                Tile.GutterPaddingPixels    = (*TileEntry)["GutterPaddingPixels"].value_or(8.0);
                OutModel.Tiles.push_back(Tile);
            }
        }
    }

    bool AssignmentSectionSeen = false;
    for (const BinarySectionBlock& Section : Payload.BinarySections)
    {
        if (Section.SubFormatTag == ".UVTile" && (Section.PayloadBytes.size() % sizeof(float)) == 0u)
        {
            const std::size_t FloatCount = Section.PayloadBytes.size() / sizeof(float);
            OutModel.ParameterizedUVPairs.resize(FloatCount);
            if (FloatCount > 0u)
            {
                std::memcpy(OutModel.ParameterizedUVPairs.data(), Section.PayloadBytes.data(), Section.PayloadBytes.size());
            }
        }
        else if (Section.SubFormatTag == ".UVLayerAssignment")
        {
            if (!OutModel.HasPriorityLayerAuthoringData || AssignmentSectionSeen ||
                (Section.PayloadBytes.size() % sizeof(uint16_t)) != 0u)
            {
                OutDiagnostic = "Malformed or duplicate .UVLayerAssignment binary section.";
                return false;
            }
            AssignmentSectionSeen = true;
            const std::size_t AssignmentCount = Section.PayloadBytes.size() / sizeof(uint16_t);
            OutModel.FacePriorityLayerOrdinals.resize(AssignmentCount);
            if (AssignmentCount > 0u)
            {
                std::memcpy(
                    OutModel.FacePriorityLayerOrdinals.data(),
                    Section.PayloadBytes.data(),
                    Section.PayloadBytes.size());
            }
        }
    }

    if (OutModel.HasPriorityLayerAuthoringData)
    {
        std::array<uint8_t, static_cast<std::size_t>(UINT16_MAX) + 1u> KnownOrdinals{};
        for (const UVPriorityLayerDescriptor& Layer : OutModel.PriorityLayers)
        {
            KnownOrdinals[Layer.LayerOrdinal] = 1u;
        }
        for (const uint16_t LayerOrdinal : OutModel.FacePriorityLayerOrdinals)
        {
            if (LayerOrdinal != 0u && KnownOrdinals[LayerOrdinal] == 0u)
            {
                OutDiagnostic = "UV face assignment references an unknown priority-layer ordinal.";
                return false;
            }
        }
    }

    if (OptionalOutRevision != nullptr)
    {
        return RevisionDecoder::ExtractRevisionSections(Payload, *OptionalOutRevision, OutDiagnostic);
    }
    return true;
}

bool UVDecoder::DecodeFromFile(
    const std::filesystem::path& SourcePath,
    UVSpaceDocumentModel&        OutModel,
    std::string&                 OutDiagnostic,
    Workspaces::RevisionTracker* OptionalOutRevision)
{
    SpaceContainerPayload Payload{};
    if (!SpaceContainerDecoder::DecodeFromFile(SourcePath, Payload, OutDiagnostic))
    {
        return false;
    }
    return ExtractModel(Payload, OutModel, OutDiagnostic, OptionalOutRevision);
}

} // namespace Frontier::Codecs
