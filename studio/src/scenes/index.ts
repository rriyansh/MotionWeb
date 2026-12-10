import React from "react";
import { SceneConfig } from "../types";
import { Scene1 } from "./Scene1";
import { Scene2 } from "./Scene2";

export type SceneComponent = React.FC<{
  scene: SceneConfig;
  backgroundColor: string;
}>;

export const SCENE_REGISTRY: Record<string, SceneComponent> = {
  Scene1,
  Scene2,
};
