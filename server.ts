import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const MODE_INSTRUCTIONS: Record<string, string> = {
  auto: "Aim for balanced, true-to-life studio photography enhancement: recover lost shadow and highlight detail, neutralize unnatural color casts while preserving natural atmosphere, add crisp micro-contrast, and keep skin tones authentic.",
  portrait: "Prioritize flattering natural skin tones, gentle shadow lift on facial features, soft highlight roll-off, warm balanced white balance, and subtle clarity without harsh pore exaggeration.",
  vivid: "Maximize dynamic range, sky and foliage separation, punchy contrast, crisp architectural/landscape detail, and vibrant yet believable color richness.",
  editorial: "Create a refined film-grade tonal curve with controlled contrast, clean rich blacks, natural warmth, restrained vibrance, and crisp micro-detail.",
};

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(min, Math.min(max, Math.round(val)));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.post("/api/enhance", async (req, res) => {
    try {
      const { imageBase64, mimeType, mode = "auto" } = req.body ?? {};

      if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
        res.status(400).json({ error: "Missing image data." });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.",
          code: "MISSING_API_KEY",
        });
        return;
      }

      const safeMime =
        typeof mimeType === "string" && mimeType.startsWith("image/")
          ? mimeType
          : "image/jpeg";
      const modeDirective =
        MODE_INSTRUCTIONS[String(mode)] ?? MODE_INSTRUCTIONS.auto;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            {
              text: [
                "Inspect this photograph carefully as a senior digital colorist and retoucher.",
                modeDirective,
                "Evaluate its current exposure, shadow clipping, blown highlights, white balance color cast, tonal contrast, color vibrance, midtone clarity, and edge sharpness.",
                "Return precise calibration parameters to elevate the image noticeably without clipping highlights, crushing shadows, or oversaturating skin tones.",
                "Keep numeric values strictly within the requested ranges.",
              ].join(" "),
            },
          ],
        },
        config: {
          systemInstruction:
            "You are an expert photography colorist. Analyze uploaded images accurately and return clean, practical color-grading parameters in JSON.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              profileName: {
                type: Type.STRING,
                description:
                  "Short 2-4 word name for the applied enhancement look, e.g. 'Balanced Daylight Recovery'.",
              },
              diagnosis: {
                type: Type.STRING,
                description:
                  "One concise plain-English sentence explaining what was improved in this specific photo.",
              },
              exposure: {
                type: Type.NUMBER,
                description: "Exposure shift from -45 to +45 (0 = neutral).",
              },
              contrast: {
                type: Type.NUMBER,
                description: "Tonal contrast from -25 to +45 (0 = neutral).",
              },
              highlights: {
                type: Type.NUMBER,
                description:
                  "Highlight recovery from -60 (recover bright areas) to +35.",
              },
              shadows: {
                type: Type.NUMBER,
                description:
                  "Shadow lift from -20 to +65 (positive lifts dark shadows).",
              },
              warmth: {
                type: Type.NUMBER,
                description:
                  "Color temperature shift from -35 (cooler) to +35 (warmer).",
              },
              tint: {
                type: Type.NUMBER,
                description:
                  "Green-magenta tint balance from -20 (greener) to +20 (more magenta).",
              },
              vibrance: {
                type: Type.NUMBER,
                description:
                  "Smart color vibrance from -20 to +55 (boosts muted tones gently).",
              },
              clarity: {
                type: Type.NUMBER,
                description:
                  "Midtone micro-contrast from 0 to 50.",
              },
              sharpness: {
                type: Type.NUMBER,
                description:
                  "Edge detail sharpening from 0 to 60.",
              },
              autoLevels: {
                type: Type.NUMBER,
                description:
                  "Adaptive black/white point stretch strength from 0 to 65.",
              },
            },
            required: [
              "profileName",
              "diagnosis",
              "exposure",
              "contrast",
              "highlights",
              "shadows",
              "warmth",
              "tint",
              "vibrance",
              "clarity",
              "sharpness",
              "autoLevels",
            ],
          },
        },
      });

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "AI analysis returned an empty response. Please try again.",
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;

      res.json({
        profileName:
          typeof parsed.profileName === "string" && parsed.profileName.trim()
            ? parsed.profileName.trim()
            : "Studio Auto Enhance",
        diagnosis:
          typeof parsed.diagnosis === "string" && parsed.diagnosis.trim()
            ? parsed.diagnosis.trim()
            : "Balanced exposure, recovered shadow detail, and refined color contrast.",
        params: {
          exposure: clamp(Number(parsed.exposure), -45, 45),
          contrast: clamp(Number(parsed.contrast), -25, 45),
          highlights: clamp(Number(parsed.highlights), -60, 35),
          shadows: clamp(Number(parsed.shadows), -20, 65),
          warmth: clamp(Number(parsed.warmth), -35, 35),
          tint: clamp(Number(parsed.tint), -20, 20),
          vibrance: clamp(Number(parsed.vibrance), -20, 55),
          clarity: clamp(Number(parsed.clarity), 0, 50),
          sharpness: clamp(Number(parsed.sharpness), 0, 60),
          autoLevels: clamp(Number(parsed.autoLevels), 0, 65),
        },
      });
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      const status = typeof err?.status === "number" ? err.status : 500;
      const message =
        err?.message || "Failed to analyze and enhance the image.";

      if (status === 403 || message.includes("API_KEY_INVALID")) {
        res.status(403).json({
          error:
            "Invalid or unauthorized Gemini API key. Check your key in Settings > Secrets.",
          code: "API_KEY_INVALID",
        });
        return;
      }

      if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
        res.status(429).json({
          error:
            "Rate limit reached on Gemini API. Wait a moment and retry enhancement.",
          code: "RESOURCE_EXHAUSTED",
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: message,
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Kroma Lab server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
