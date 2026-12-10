import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { KineticText } from "../components/KineticText";
import { SceneConfig } from "../types";

interface SceneProps {
  scene: SceneConfig;
  backgroundColor: string;
}

export const Scene1: React.FC<SceneProps> = ({ scene, backgroundColor }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const baseUnit = Math.min(width, height);

  const glowScale = interpolate(frame, [0, durationInFrames], [0.85, 1.2]);
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          position: "absolute",
          width: baseUnit * 0.75,
          height: baseUnit * 0.75,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${scene.accentColor}44 0%, transparent 70%)`,
          transform: `scale(${glowScale})`,
        }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: baseUnit * 0.03,
          zIndex: 1,
          padding: baseUnit * 0.06,
        }}
      >
        <KineticText text={scene.title} fontSize={Math.round(baseUnit * 0.09)} />
        <KineticText
          text={scene.subtitle}
          delayFrames={10}
          fontSize={Math.round(baseUnit * 0.036)}
          color="#A1A1AA"
          fontWeight={500}
        />
      </div>
    </AbsoluteFill>
  );
};
