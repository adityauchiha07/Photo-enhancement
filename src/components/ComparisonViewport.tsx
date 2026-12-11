import React, { useCallback, useRef, useState } from "react";
import { Columns2, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";
import type { CompareLayout } from "../types/enhancer";

interface ComparisonViewportProps {
  originalUrl: string;
  enhancedUrl: string | null;
  isProcessing: boolean;
  width: number;
  height: number;
  layout: CompareLayout;
  onLayoutChange: (layout: CompareLayout) => void;
  profileName?: string;
}

export const ComparisonViewport: React.FC<ComparisonViewportProps> = ({
  originalUrl,
  enhancedUrl,
  isProcessing,
  width,
  height,
  layout,
  onLayoutChange,
  profileName,
}) => {
  const [splitPercent, setSplitPercent] = useState(50);
  const [zoomed, setZoomed] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = splitContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(2, Math.min(98, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPercent((prev) => Math.max(2, prev - 3));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPercent((prev) => Math.min(98, prev + 3));
    }
  };

  const aspectRatioStyle =
    width > 0 && height > 0 ? { aspectRatio: `${width} / ${height}` } : undefined;

  return (
    <div className="flex flex-col gap-4">
      {/* Viewport Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
          <span>
            {width} × {height} px
          </span>
          {profileName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-zinc-300">{profileName}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Comparison layout"
            className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1 border border-zinc-800"
          >
            <button
              type="button"
              onClick={() => onLayoutChange("side-by-side")}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layout === "side-by-side"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              Side by Side
            </button>
            <button
              type="button"
              onClick={() => onLayoutChange("split")}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layout === "split"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Split Slider
            </button>
          </div>

          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {zoomed ? (
              <>
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                Fit Frame
              </>
            ) : (
              <>
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                Inspect Detail
              </>
            )}
          </button>
        </div>
      </div>

      {/* Side-by-Side Dual Pane View */}
      {layout === "side-by-side" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Original Frame */}
          <figure className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5 text-xs text-zinc-400">
              <span className="font-medium text-zinc-300">Original</span>
              <span className="font-mono tabular-nums">Unprocessed</span>
            </div>
            <div
              className={`relative w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 ${
                zoomed ? "overflow-auto max-h-[540px]" : "max-h-[540px]"
              }`}
              style={!zoomed ? aspectRatioStyle : undefined}
            >
              <img
                src={originalUrl}
                alt="Original uploaded photograph"
                referrerPolicy="no-referrer"
                className={
                  zoomed
                    ? "max-w-none w-[150%] h-auto block select-none"
                    : "h-full w-full object-contain block select-none"
                }
              />
            </div>
          </figure>

          {/* Enhanced Frame */}
          <figure className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5 text-xs text-zinc-400">
              <span className="font-medium text-zinc-50">Enhanced</span>
              <span className="font-mono tabular-nums text-blue-400">
                {isProcessing ? "Analyzing…" : "AI Graded"}
              </span>
            </div>
            <div
              className={`relative w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 ${
                zoomed ? "overflow-auto max-h-[540px]" : "max-h-[540px]"
              }`}
              style={!zoomed ? aspectRatioStyle : undefined}
            >
              <img
                src={enhancedUrl ?? originalUrl}
                alt="AI enhanced photograph"
                referrerPolicy="no-referrer"
                className={`${
                  zoomed
                    ? "max-w-none w-[150%] h-auto block select-none"
                    : "h-full w-full object-contain block select-none"
                } transition-opacity duration-200 ${
                  isProcessing ? "opacity-55" : "opacity-100"
                }`}
              />
              {isProcessing && (
                <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[2px]">
                  <div className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-blue-500" />
                    <span>Analyzing lighting and tone…</span>
                  </div>
                </div>
              )}
            </div>
          </figure>
        </div>
      ) : (
        /* Interactive Split-Curtain View */
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-0.5 text-xs text-zinc-400">
            <span>Original (Left)</span>
            <span className="font-mono tabular-nums">
              Split {Math.round(splitPercent)}%
            </span>
            <span className="text-zinc-200 font-medium">Enhanced (Right)</span>
          </div>

          <div
            ref={splitContainerRef}
            role="slider"
            tabIndex={0}
            aria-label="Before and after comparison divider"
            aria-valuemin={2}
            aria-valuemax={98}
            aria-valuenow={Math.round(splitPercent)}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative mx-auto w-full max-h-[560px] overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 select-none cursor-ew-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            style={aspectRatioStyle}
          >
            {/* Base layer: Enhanced */}
            <img
              src={enhancedUrl ?? originalUrl}
              alt="Enhanced photograph"
              referrerPolicy="no-referrer"
              className={`h-full w-full object-contain block pointer-events-none ${
                zoomed ? "scale-125" : ""
              }`}
            />

            {/* Clipped overlay layer: Original */}
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none"
              style={{
                clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
              }}
            >
              <img
                src={originalUrl}
                alt="Original photograph"
                referrerPolicy="no-referrer"
                className={`h-full w-full object-contain block ${
                  zoomed ? "scale-125" : ""
                }`}
              />
            </div>

            {/* Vertical Hairline & Handle */}
            <div
              className="absolute inset-y-0 w-px bg-white/90 pointer-events-none"
              style={{ left: `${splitPercent}%` }}
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-zinc-950/90 text-zinc-50 shadow-md">
                <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>

            {isProcessing && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/55 backdrop-blur-[2px] pointer-events-none">
                <div className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-blue-500" />
                  <span>Analyzing lighting and tone…</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
