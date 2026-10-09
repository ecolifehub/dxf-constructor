import React, { useState, forwardRef } from "react";
import ConstructionSnapshot3D from "@/components/datasheet/ConstructionSnapshot3D";
import DatasheetCard from "@/components/datasheet/DatasheetCard";

const BatchDatasheetCard = forwardRef(({ data }, _ref) => {
  const [modelImage, setModelImage] = useState("");
  const isLinear = (data.luminaire_type || "linear") === "linear";

  return (
    <div>
      {isLinear && (
      <ConstructionSnapshot3D
        type={data.construction_type}
        sides={data.side_lengths}
        angles={data.angles}
        radius={Number(data.ring_radius_mm) || 0}
        length={Number(data.length_mm) || 0}
        profileW={Number(data.width_mm) || 0}
        profileH={Number(data.height_mm) || 0}
        lightDirection={data.light_direction}
        roundedCorners={!!data.rounded_corners}
        cornerRadius={Number(data.corner_radius_mm) || 0}
        filled={!!data.filled}
        viewAngle={data.view_angle || "iso"}
        onSnapshot={setModelImage}
        circleTruncated={!!data.circle_truncated}
        truncationMode={data.truncation_mode || "angle"}
        truncationAngle={Number(data.truncation_angle) || 0}
        truncationChord={Number(data.truncation_chord) || 0}
        truncationArc={Number(data.truncation_arc) || 0}
        truncationRound={!!data.truncation_round}
        truncationRoundRadius={Number(data.truncation_round_radius) || 0}
      />
      )}
      <DatasheetCard data={data} modelImage={modelImage} />
    </div>
  );
});

BatchDatasheetCard.displayName = "BatchDatasheetCard";
export default BatchDatasheetCard;