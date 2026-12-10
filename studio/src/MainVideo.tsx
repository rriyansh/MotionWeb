import React from "react";
import { AbsoluteFill, Audio, Series, staticFile } from "remotion";
import configData from "./config.json";
import { SCENE_REGISTRY } from "./scenes";
import { ProjectConfig } from "./types";

const config = configData as ProjectConfig;

export const MainVideo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: config.backgroundColor }}>
      <Series>
        {config.scenes.map((scene) => {
          const Component = SCENE_REGISTRY[scene.component];
          if (!Component) {
            return null;
          }
          return (
            <Series.Sequence key={scene.id} durationInFrames={scene.durationInFrames}>
              <Component scene={scene} backgroundColor={config.backgroundColor} />
              {scene.audioFile ? <Audio src={staticFile(scene.audioFile)} /> : null}
            </Series.Sequence>
          );
        })}
      </Series>
    </AbsoluteFill>
  );
};
