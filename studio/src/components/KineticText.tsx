import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

interface KineticTextProps {
  text: string;
  delayFrames?: number;
  fontSize: number;
  color?: string;
  fontWeight?: number;
  maxWidth?: string | number;
}

export const KineticText: React.FC<KineticTextProps> = ({
  text,
  delayFrames = 0,
  fontSize,
  color = "#FFFFFF",
  fontWeight = 800,
  maxWidth = "85%",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const progress = spring({
    frame: frame - delayFrames,
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.8 },
  });

  const translateY = interpolate(progress, [0, 1], [48, 0]);
  const opacity = interpolate(progress, [0, 0.6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        fontSize,
        fontWeight,
        color,
        maxWidth,
        lineHeight: 1.15,
        textAlign: "center",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        letterSpacing: "-0.02em",
        transform: `translateY(${translateY}px)`,
        opacity,
      }}
    >
      {text}
    </div>
  );
};
