import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Download,
  ImagePlus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { AdjustmentPanel } from "./components/AdjustmentPanel";
import { ComparisonViewport } from "./components/ComparisonViewport";
import {
  createAnalysisPayload,
  loadImageElement,
  renderEnhancedPreview,
  renderFullResolutionBlob,
} from "./lib/imageEnhancer";
import {
  DEFAULT_PARAMS,
  type CompareLayout,
  type DownloadFormat,
  type EnhanceMode,
  type EnhancementAnalysis,
  type EnhancementParams,
  type PhotoSource,
  type SamplePhotoItem,
} from "./types/enhancer";

const SAMPLE_PHOTOS: SamplePhotoItem[] = [
  {
    id: "portrait",
    title: "Dusk Street Portrait",
    subject: "Underexposed shade · 35mm",
    src: "/src/assets/images/sample_portrait_backlit_1796975286278.jpg",
    filename: "street-portrait.jpg",
  },
  {
    id: "landscape",
    title: "Coastal Cliffside Mist",
    subject: "Atmospheric haze · Daylight",
    src: "/src/assets/images/sample_landscape_haze_1796975285683.jpg",
    filename: "coastal-cliffside.jpg",
  },
  {
    id: "cafe",
    title: "Rainy Café Still Life",
    subject: "Mixed tungsten light · Indoor",
    src: "/src/assets/images/sample_cafe_indoor_1796975286024.jpg",
    filename: "rainy-cafe.jpg",
  },
];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const [photo, setPhoto] = useState<PhotoSource | null>(null);
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<EnhanceMode>("auto");
  const [layout, setLayout] = useState<CompareLayout>("side-by-side");
  const [format, setFormat] = useState<DownloadFormat>("png");

  const [params, setParams] = useState<EnhancementParams>(DEFAULT_PARAMS);
  const [aiParams, setAiParams] = useState<EnhancementParams | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{
    profileName: string;
    diagnosis: string;
  } | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef(0);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Re-render preview whenever adjustment sliders change
  const updatePreview = useCallback((nextParams: EnhancementParams) => {
    const img = loadedImageRef.current;
    if (!img) return;
    const url = renderEnhancedPreview(img, nextParams);
    setEnhancedUrl(url);
  }, []);

  const runAiEnhancement = useCallback(
    async (img: HTMLImageElement, targetMode: EnhanceMode) => {
      const requestId = ++activeRequestIdRef.current;
      setIsProcessing(true);
      setErrorMessage(null);

      try {
        const { base64, mimeType } = createAnalysisPayload(img);
        const response = await fetch("/api/enhance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: base64,
            mimeType,
            mode: targetMode,
          }),
        });

        const payload = await response.json();

        if (requestId !== activeRequestIdRef.current) return;

        if (!response.ok) {
          throw new Error(
            payload?.error || "Enhancement request failed. Please try again."
          );
        }

        const result = payload as EnhancementAnalysis;
        setParams(result.params);
        setAiParams(result.params);
        setAnalysisMeta({
          profileName: result.profileName,
          diagnosis: result.diagnosis,
        });
        const rendered = renderEnhancedPreview(img, result.params);
        setEnhancedUrl(rendered);
      } catch (err: unknown) {
        if (requestId !== activeRequestIdRef.current) return;
        const message =
          err instanceof Error
            ? err.message
            : "Unable to enhance photo right now.";
        setErrorMessage(message);
        setEnhancedUrl(img.src);
      } finally {
        if (requestId === activeRequestIdRef.current) {
          setIsProcessing(false);
        }
      }
    },
    []
  );

  const loadPhotoSource = useCallback(
    async (
      url: string,
      name: string,
      mimeType: string,
      fileSizeBytes?: number,
      isObjectUrl = false
    ) => {
      setErrorMessage(null);

      if (objectUrlRef.current && objectUrlRef.current !== url) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (isObjectUrl) {
        objectUrlRef.current = url;
      }

      try {
        const img = await loadImageElement(url);
        loadedImageRef.current = img;

        setPhoto({
          id: `${Date.now()}`,
          name,
          originalUrl: url,
          width: img.naturalWidth,
          height: img.naturalHeight,
          fileSizeBytes,
          mimeType,
        });
        setEnhancedUrl(null);
        setAiParams(null);
        setAnalysisMeta(null);
        setParams(DEFAULT_PARAMS);

        await runAiEnhancement(img, mode);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not open the selected photo.";
        setErrorMessage(msg);
      }
    },
    [mode, runAiEnhancement]
  );

  const handleFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setErrorMessage("Please upload a valid image file (JPEG, PNG, or WebP).");
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setErrorMessage("Please choose an image smaller than 20 MB.");
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      void loadPhotoSource(
        objectUrl,
        file.name,
        file.type || "image/jpeg",
        file.size,
        true
      );
    },
    [loadPhotoSource]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
    e.target.value = "";
  };

  const handleSampleSelect = (sample: SamplePhotoItem) => {
    void loadPhotoSource(sample.src, sample.filename, "image/jpeg");
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleModeChange = (nextMode: EnhanceMode) => {
    setMode(nextMode);
    if (loadedImageRef.current) {
      void runAiEnhancement(loadedImageRef.current, nextMode);
    }
  };

  const handleParamChange = (key: keyof EnhancementParams, value: number) => {
    const next = { ...params, [key]: value };
    setParams(next);
    updatePreview(next);
  };

  const handleResetToAi = () => {
    if (!aiParams) return;
    setParams(aiParams);
    updatePreview(aiParams);
  };

  const handleDownload = async () => {
    const img = loadedImageRef.current;
    if (!img || !photo) return;
    setIsDownloading(true);
    try {
      const blob = await renderFullResolutionBlob(img, params, format);
      const downloadUrl = URL.createObjectURL(blob);
      const baseName = photo.name.replace(/\.[^/.]+$/, "");
      const ext = format === "png" ? "png" : "jpg";

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `${baseName}-enhanced.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to export image."
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const openUploadPicker = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-50 flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="border-b border-zinc-800/90 bg-[#09090B]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setPhoto(null);
              setEnhancedUrl(null);
              setErrorMessage(null);
            }}
            className="font-display text-lg font-semibold tracking-tight text-zinc-50 whitespace-nowrap shrink-0"
          >
            Kroma Lab
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <a
              href="#studio"
              className="hover:text-zinc-50 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Studio
            </a>
            <a
              href="#samples"
              className="hover:text-zinc-50 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Samples
            </a>
            <a
              href="#workflow"
              className="hover:text-zinc-50 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={openUploadPicker}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Photo
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {!photo ? (
          /* Landing + Upload Dropzone View */
          <div id="studio" className="mx-auto max-w-[1320px] px-6 py-12 md:py-16">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-between gap-8">
                <div className="flex flex-col gap-4">
                  <p className="text-xs font-medium text-zinc-400">
                    AI Colorist &amp; Tone Calibration
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-50 leading-[1.08] text-balance">
                    Upload a photo. Enhance it in one step.
                  </h1>
                  <p className="text-base leading-relaxed text-zinc-400 max-w-md">
                    Drop any portrait, travel shot, or low-light image. Our AI
                    inspects exposure, white balance, and dynamic range,
                    enhances it automatically, and presents a side-by-side
                    comparison ready for full-resolution download.
                  </p>
                </div>

                <div className="border-t border-zinc-800 pt-6 grid grid-cols-3 gap-4 text-left">
                  <div>
                    <div className="font-mono text-sm font-medium tabular-nums text-zinc-100">
                      01
                    </div>
                    <div className="mt-1 text-xs text-zinc-400">
                      Auto-grade on upload
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-sm font-medium tabular-nums text-zinc-100">
                      02
                    </div>
                    <div className="mt-1 text-xs text-zinc-400">
                      Compare side by side
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-sm font-medium tabular-nums text-zinc-100">
                      03
                    </div>
                    <div className="mt-1 text-xs text-zinc-400">
                      Export full resolution
                    </div>
                  </div>
                </div>
              </div>

              {/* Primary Upload Dropzone */}
              <div className="lg:col-span-7 flex">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={openUploadPicker}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openUploadPicker();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex w-full min-h-[340px] flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isDragging
                      ? "border-blue-500 bg-blue-950/20"
                      : "border-zinc-700 bg-zinc-900/50 hover:border-zinc-500 hover:bg-zinc-900/80"
                  }`}
                >
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200">
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-xl font-semibold text-zinc-100">
                    Drop your photo here, or browse
                  </h2>
                  <p className="mt-2 text-sm text-zinc-400">
                    JPEG, PNG, or WebP up to 20 MB · Processed at full native
                    resolution
                  </p>
                  <span className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap">
                    Select Photo
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </section>

            {errorMessage && (
              <div
                role="alert"
                className="mt-6 flex items-center gap-3 rounded-lg border border-red-900/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Curated Sample Photographs */}
            <section
              id="samples"
              className="mt-16 border-t border-zinc-800/80 pt-10"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-4 mb-6">
                <div>
                  <h2 className="font-display text-xl font-semibold text-zinc-100">
                    Test with a sample photo
                  </h2>
                  <p className="mt-1 text-sm text-zinc-400">
                    Select any unedited frame below to run automatic AI
                    enhancement and inspect the side-by-side result.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSampleSelect(sample)}
                    className="group flex flex-col text-left rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden hover:border-zinc-600 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-950">
                      <img
                        src={sample.src}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-4 flex flex-col gap-1">
                      <span className="text-sm font-medium text-zinc-100 group-hover:text-blue-400 transition-colors">
                        {sample.title}
                      </span>
                      <span className="text-xs text-zinc-400">
                        {sample.subject}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Simple Workflow Explanation */}
            <section
              id="workflow"
              className="mt-16 border-t border-zinc-800/80 pt-10 grid grid-cols-1 md:grid-cols-3 gap-8"
            >
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Adaptive Tone Mapping
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  AI evaluates highlight clipping, shadow depth, and midtone
                  distribution to lift detail naturally without washing out blacks.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Skin-Safe Color Balance
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  Neutralizes indoor tungsten or cool shade casts while
                  protecting natural skin hues from oversaturation.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Lossless Full-Resolution Export
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  Your original pixels stay on your device and export cleanly at
                  native camera resolution in PNG or JPEG format.
                </p>
              </div>
            </section>
          </div>
        ) : (
          /* Active Comparison & Download Studio */
          <div
            className="mx-auto max-w-[1320px] px-6 py-6"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            {/* Studio Action Header */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h1 className="text-sm font-semibold text-zinc-100 truncate max-w-[260px]">
                  {photo.name}
                </h1>
                <span className="text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-zinc-400">
                  {photo.width} × {photo.height}
                </span>
                {photo.fileSizeBytes && (
                  <>
                    <span className="text-zinc-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-zinc-400">
                      {formatBytes(photo.fileSizeBytes)}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={openUploadPicker}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload Another
                </button>

                <div
                  role="group"
                  aria-label="Export format"
                  className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setFormat("png")}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      format === "png"
                        ? "bg-zinc-800 text-zinc-50"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat("jpeg")}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      format === "jpeg"
                        ? "bg-zinc-800 text-zinc-50"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    JPG
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isProcessing || isDownloading}
                  onClick={handleDownload}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {isDownloading ? "Preparing File…" : "Download Enhanced"}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-900/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (loadedImageRef.current) {
                      void runAiEnhancement(loadedImageRef.current, mode);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-md border border-red-700/60 bg-red-950/60 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry AI Enhance
                </button>
              </div>
            )}

            {/* Main Studio Grid: Comparison Canvas + Fine-Tune Sidebar */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-9 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5">
                <ComparisonViewport
                  originalUrl={photo.originalUrl}
                  enhancedUrl={enhancedUrl}
                  isProcessing={isProcessing}
                  width={photo.width}
                  height={photo.height}
                  layout={layout}
                  onLayoutChange={setLayout}
                  profileName={analysisMeta?.profileName}
                />
              </div>

              <div className="lg:col-span-3">
                <AdjustmentPanel
                  mode={mode}
                  onModeChange={handleModeChange}
                  params={params}
                  aiParams={aiParams}
                  onParamChange={handleParamChange}
                  onResetToAi={handleResetToAi}
                  profileName={analysisMeta?.profileName}
                  diagnosis={analysisMeta?.diagnosis}
                  isProcessing={isProcessing}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-800/80 py-5">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-zinc-500">
          <span>Kroma Lab</span>
          <span>Full-resolution client export · Powered by Gemini Vision</span>
        </div>
      </footer>
    </div>
  );
}
