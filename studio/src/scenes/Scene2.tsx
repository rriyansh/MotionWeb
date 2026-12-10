import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { KineticText } from "../components/KineticText";
import { SceneConfig } from "../types";

interface SceneProps {
  scene: SceneConfig;
  backgroundColor: string;
}

export const Scene2: React.FC<SceneProps> = ({ scene, backgroundColor }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const baseUnit = Math.min(width, height);

  const cardSpring = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 100 },
  });

  const cardScale = interpolate(cardSpring, [0, 1], [0.9, 1]);
  const barWidth = interpolate(frame, [10, Math.min(45, durationInFrames)], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        justifyContent: "center",
        alignItems: "center",
        padding: baseUnit * 0.08,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: width > height ? "78%" : "90%",
          padding: baseUnit * 0.07,
          borderRadius: baseUnit * 0.035,
          backgroundColor: "#18181B",
          border: `2px solid ${scene.accentColor}55`,
          boxShadow: `0 24px 80px ${scene.accentColor}22`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: baseUnit * 0.03,
          transform: `scale(${cardScale})`,
        }}
      >
        <div
          style={{
            width: `${barWidth}%`,
            maxWidth: baseUnit * 0.2,
            height: 6,
            borderRadius: 999,
            backgroundColor: scene.accentColor,
          }}
        />
        <KineticText text={scene.title} delayFrames={4} fontSize={Math.round(baseUnit * 0.075)} />
        <KineticText
          text={scene.subtitle}
          delayFrames={14}
          fontSize={Math.round(baseUnit * 0.034)}
          color="#D4D4D8"
          fontWeight={400}
        />
      </div>
    </AbsoluteFill>
  );
};
