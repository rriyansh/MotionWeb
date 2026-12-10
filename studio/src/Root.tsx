import React from "react";
import { Composition } from "remotion";
import configData from "./config.json";
import { MainVideo } from "./MainVideo";
import { getCanvasSize, ProjectConfig } from "./types";

const config = configData as ProjectConfig;

export const RemotionRoot: React.FC = () => {
  const { width, height } = getCanvasSize(config.aspectRatio);
  const totalFrames = Math.max(
    1,
    config.scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0)
  );

  return (
    <Composition
      id="MotionWebVideo"
      component={MainVideo}
      durationInFrames={totalFrames}
      fps={config.fps}
      width={width}
      height={height}
    />
  );
};
