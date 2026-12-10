export type AspectRatio = "16:9" | "9:16" | "1:1";

export interface SceneConfig {
  id: string;
  component: string;
  title: string;
  subtitle: string;
  voiceover: string;
  accentColor: string;
  durationInFrames: number;
  audioFile: string;
}

export interface ProjectConfig {
  aspectRatio: AspectRatio;
  fps: number;
  voice: string;
  sceneBufferSeconds: number;
  backgroundColor: string;
  scenes: SceneConfig[];
}

export function getCanvasSize(ratio: AspectRatio): { width: number; height: number } {
  switch (ratio) {
    case "9:16":
      return { width: 1080, height: 1920 };
    case "1:1":
      return { width: 1080, height: 1080 };
    case "16:9":
    default:
      return { width: 1920, height: 1080 };
  }
}
