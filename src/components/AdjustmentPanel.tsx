import React from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import type { EnhanceMode, EnhancementParams } from "../types/enhancer";

interface AdjustmentPanelProps {
  mode: EnhanceMode;
  onModeChange: (mode: EnhanceMode) => void;
  params: EnhancementParams;
  aiParams: EnhancementParams | null;
  onParamChange: (key: keyof EnhancementParams, value: number) => void;
  onResetToAi: () => void;
  profileName?: string;
  diagnosis?: string;
  isProcessing: boolean;
}

const MODE_OPTIONS: Array<{ id: EnhanceMode; label: string }> = [
  { id: "auto", label: "Auto Natural" },
  { id: "portrait", label: "Portrait" },
  { id: "vivid", label: "Crisp HDR" },
  { id: "editorial", label: "Film Warmth" },
];

interface SliderSpec {
  key: keyof EnhancementParams;
  label: string;
  min: number;
  max: number;
}

const SLIDERS: SliderSpec[] = [
  { key: "exposure", label: "Exposure", min: -50, max: 50 },
  { key: "contrast", label: "Contrast", min: -35, max: 55 },
  { key: "shadows", label: "Shadows", min: -25, max: 70 },
  { key: "highlights", label: "Highlights", min: -65, max: 40 },
  { key: "warmth", label: "Warmth", min: -40, max: 40 },
  { key: "vibrance", label: "Vibrance", min: -25, max: 60 },
  { key: "clarity", label: "Clarity", min: 0, max: 60 },
  { key: "sharpness", label: "Sharpness", min: 0, max: 70 },
  { key: "autoLevels", label: "Auto Levels", min: 0, max: 75 },
];

export const AdjustmentPanel: React.FC<AdjustmentPanelProps> = ({
  mode,
  onModeChange,
  params,
  aiParams,
  onParamChange,
  onResetToAi,
  profileName,
  diagnosis,
  isProcessing,
}) => {
  const isModified =
    aiParams !== null &&
    SLIDERS.some((s) => params[s.key] !== aiParams[s.key]);

  return (
    <aside className="flex flex-col gap-5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
      {/* AI Enhancement Look Switcher */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">
            Enhancement Profile
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-zinc-950 p-1 border border-zinc-800/80">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isProcessing}
              onClick={() => onModeChange(opt.id)}
              className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                mode === opt.id
                  ? "bg-blue-600 text-white"
                  : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* AI Diagnosis Note */}
      {(profileName || diagnosis) && (
        <div className="border-t border-zinc-800 pt-4">
          <div className="text-xs font-medium text-zinc-200 mb-1">
            {profileName ?? "AI Enhancement Summary"}
          </div>
          <p className="text-xs leading-relaxed text-zinc-400">
            {diagnosis}
          </p>
        </div>
      )}

      {/* Fine-Tune Sliders */}
      <div className="border-t border-zinc-800 pt-4 flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <span>Tone &amp; Detail</span>
          </div>
          {isModified && (
            <button
              type="button"
              onClick={onResetToAi}
              className="flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset to AI
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {SLIDERS.map((slider) => {
            const val = params[slider.key];
            const formatted = val > 0 ? `+${val}` : `${val}`;
            return (
              <label
                key={slider.key}
                className="flex flex-col gap-1.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">{slider.label}</span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    {formatted}
                  </span>
                </div>
                <input
                  type="range"
                  min={slider.min}
                  max={slider.max}
                  step={1}
                  value={val}
                  onChange={(e) =>
                    onParamChange(slider.key, Number(e.target.value))
                  }
                  className="darkroom-slider w-full"
                />
              </label>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
