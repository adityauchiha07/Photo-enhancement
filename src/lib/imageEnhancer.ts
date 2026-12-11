import type { DownloadFormat, EnhancementParams } from "../types/enhancer";

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Loads an image URL (blob URL, data URL, or same-origin asset) into an HTMLImageElement.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = src;
  });
}

/**
 * Generates a compact JPEG base64 payload (max 1024px longest edge) for Gemini vision analysis.
 */
export function createAnalysisPayload(img: HTMLImageElement): {
  base64: string;
  mimeType: string;
} {
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }

  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  const base64 = dataUrl.split(",")[1] ?? "";
  return { base64, mimeType: "image/jpeg" };
}

/**
 * Computes fast box blur over RGBA channels for local clarity / unsharp operations.
 */
function boxBlurLuma(
  luma: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const temp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  const windowSize = radius * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    let sum = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const sx = Math.max(0, Math.min(width - 1, dx));
      sum += luma[rowOffset + sx];
    }
    for (let x = 0; x < width; x++) {
      temp[rowOffset + x] = sum / windowSize;
      const removeX = Math.max(0, x - radius);
      const addX = Math.min(width - 1, x + radius + 1);
      sum += luma[rowOffset + addX] - luma[rowOffset + removeX];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const sy = Math.max(0, Math.min(height - 1, dy));
      sum += temp[sy * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / windowSize;
      const removeY = Math.max(0, y - radius);
      const addY = Math.min(height - 1, y + radius + 1);
      sum += temp[addY * width + x] - temp[removeY * width + x];
    }
  }

  return out;
}

/**
 * Applies calibrated darkroom pixel processing to an ImageData buffer in-place.
 */
export function applyEnhancementToImageData(
  imageData: ImageData,
  params: EnhancementParams
): ImageData {
  const { width, height, data } = imageData;
  const totalPixels = width * height;

  // 1. Histogram analysis for adaptive auto-levels
  let lowPoint = 0;
  let highPoint = 255;
  const autoStrength = clamp01(params.autoLevels / 100);

  if (autoStrength > 0.01) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(
        0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      );
      hist[lum]++;
    }
    const lowThresh = totalPixels * 0.004;
    const highThresh = totalPixels * 0.996;
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= lowThresh) {
        lowPoint = b;
        break;
      }
    }
    acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= highThresh) {
        highPoint = b;
        break;
      }
    }
  }

  // Cap extreme stretching so dark moody photos remain natural
  const effectiveLow = Math.min(lowPoint, 42) * autoStrength;
  const effectiveHigh = 255 - Math.min(255 - highPoint, 42) * autoStrength;
  const levelSpan = Math.max(32, effectiveHigh - effectiveLow);

  const expMul = Math.pow(2, params.exposure / 68);
  const contrastFactor = params.contrast / 100;
  const shadowLift = params.shadows / 100;
  const highlightShift = params.highlights / 100;
  const warmthShift = (params.warmth / 100) * 26;
  const tintShift = (params.tint / 100) * 18;
  const vibranceStrength = params.vibrance / 100;
  const clarityStrength = (params.clarity / 100) * 0.65;
  const sharpStrength = (params.sharpness / 100) * 0.85;

  const lumaBuffer = new Float32Array(totalPixels);

  // 2. Per-pixel tonal & color grading pass
  for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Adaptive levels stretch
    if (autoStrength > 0.01) {
      r = ((r - effectiveLow) * 255) / levelSpan;
      g = ((g - effectiveLow) * 255) / levelSpan;
      b = ((b - effectiveLow) * 255) / levelSpan;
    }

    // White balance (temperature & tint)
    r += warmthShift + tintShift * 0.45;
    g -= tintShift * 0.65;
    b -= warmthShift - tintShift * 0.45;

    // Normalize 0..1 for tonal curve
    let rn = clamp01(r / 255);
    let gn = clamp01(g / 255);
    let bn = clamp01(b / 255);

    // Exposure with soft highlight roll-off
    if (params.exposure !== 0) {
      rn = rn * expMul;
      gn = gn * expMul;
      bn = bn * expMul;
      if (expMul > 1) {
        rn = rn / (1 + 0.12 * Math.max(0, rn - 0.65));
        gn = gn / (1 + 0.12 * Math.max(0, gn - 0.65));
        bn = bn / (1 + 0.12 * Math.max(0, bn - 0.65));
      }
    }

    const lum = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;

    // Shadow & highlight recovery using smooth luminance masks
    let toneScale = 1;
    if (shadowLift !== 0) {
      const shadowMask = Math.pow(1 - clamp01(lum), 2.1);
      toneScale += shadowLift * 0.58 * shadowMask;
    }
    if (highlightShift !== 0) {
      const highlightMask = Math.pow(clamp01(lum), 1.9);
      toneScale += highlightShift * 0.38 * highlightMask;
    }

    rn = clamp01(rn * toneScale);
    gn = clamp01(gn * toneScale);
    bn = clamp01(bn * toneScale);

    // Smooth S-curve contrast
    if (contrastFactor !== 0) {
      const applyContrast = (c: number) => {
        const sCurve = 0.5 - 0.5 * Math.cos(Math.PI * c);
        return clamp01(c + (sCurve - c) * contrastFactor * 0.85);
      };
      rn = applyContrast(rn);
      gn = applyContrast(gn);
      bn = applyContrast(bn);
    }

    // Smart Vibrance with skin-tone protection
    if (vibranceStrength !== 0) {
      const maxC = Math.max(rn, gn, bn);
      const minC = Math.min(rn, gn, bn);
      const sat = maxC - minC;
      const lumAfter = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;

      // Protect warm skin hues (R > G > B with moderate saturation)
      const isSkinLike = rn > gn && gn > bn && rn - bn > 0.05 && rn - gn < 0.32;
      const skinGuard = isSkinLike ? 0.52 : 1.0;

      const amt = vibranceStrength * (1 - sat) * skinGuard * 0.9;
      rn = clamp01(lumAfter + (rn - lumAfter) * (1 + amt));
      gn = clamp01(lumAfter + (gn - lumAfter) * (1 + amt));
      bn = clamp01(lumAfter + (bn - lumAfter) * (1 + amt));
    }

    const rOut = rn * 255;
    const gOut = gn * 255;
    const bOut = bn * 255;

    data[i] = clampByte(rOut);
    data[i + 1] = clampByte(gOut);
    data[i + 2] = clampByte(bOut);
    lumaBuffer[p] = 0.2126 * rOut + 0.7152 * gOut + 0.0722 * bOut;
  }

  // 3. Midtone clarity (local high-pass) & unsharp mask sharpening
  if (clarityStrength > 0.01 || sharpStrength > 0.01) {
    const clarityBlurred =
      clarityStrength > 0.01
        ? boxBlurLuma(lumaBuffer, width, height, Math.max(3, Math.round(Math.min(width, height) * 0.012)))
        : null;
    const sharpBlurred =
      sharpStrength > 0.01 ? boxBlurLuma(lumaBuffer, width, height, 1) : null;

    for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
      const l = lumaBuffer[p];
      let delta = 0;

      if (clarityBlurred) {
        const normL = l / 255;
        const midtoneMask = 4 * normL * (1 - normL);
        delta += (l - clarityBlurred[p]) * clarityStrength * midtoneMask;
      }

      if (sharpBlurred) {
        const edgeDiff = l - sharpBlurred[p];
        // Slight threshold prevents amplifying smooth-sky sensor noise
        if (Math.abs(edgeDiff) > 2.5) {
          delta += edgeDiff * sharpStrength;
        }
      }

      if (delta !== 0) {
        data[i] = clampByte(data[i] + delta);
        data[i + 1] = clampByte(data[i + 1] + delta);
        data[i + 2] = clampByte(data[i + 2] + delta);
      }
    }
  }

  return imageData;
}

/**
 * Renders an enhanced preview data URL capped at 1400px for crisp, responsive comparison.
 */
export function renderEnhancedPreview(
  img: HTMLImageElement,
  params: EnhancementParams
): string {
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  applyEnhancementToImageData(imageData, params);
  ctx.putImageData(imageData, 0, 0);

  return canvas.toDataURL("image/jpeg", 0.94);
}

/**
 * Renders the enhancement pipeline at the uploaded photo's full native resolution and returns a Blob.
 */
export function renderFullResolutionBlob(
  img: HTMLImageElement,
  params: EnhancementParams,
  format: DownloadFormat
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas 2D context unavailable."));
      return;
    }

    ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight);
    const imageData = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    applyEnhancementToImageData(imageData, params);
    ctx.putImageData(imageData, 0, 0);

    const mime = format === "png" ? "image/png" : "image/jpeg";
    const quality = format === "png" ? undefined : 0.96;

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode downloadable image."));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}
