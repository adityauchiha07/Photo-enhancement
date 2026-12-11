export type EnhanceMode = "auto" | "portrait" | "vivid" | "editorial";

export type CompareLayout = "side-by-side" | "split";

export type DownloadFormat = "png" | "jpeg";

export interface EnhancementParams {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  warmth: number;
  tint: number;
  vibrance: number;
  clarity: number;
  sharpness: number;
  autoLevels: number;
}

export interface EnhancementAnalysis {
  profileName: string;
  diagnosis: string;
  params: EnhancementParams;
}

export interface PhotoSource {
  id: string;
  name: string;
  originalUrl: string;
  width: number;
  height: number;
  fileSizeBytes?: number;
  mimeType: string;
}

export interface SamplePhotoItem {
  id: string;
  title: string;
  subject: string;
  src: string;
  filename: string;
}

export const DEFAULT_PARAMS: EnhancementParams = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  vibrance: 0,
  clarity: 0,
  sharpness: 0,
  autoLevels: 0,
};
