import { useEffect, useState } from "react";
import ImageUploader from "./components/ImageUploader";
import ResultPanel from "./components/ResultPanel";
import { AIService } from "./services/aiService";
import type { ImageState, AnalysisReport, AnalysisPreferences, QualityCheckId } from "./types/index";

const CHECK_OPTIONS: Array<{ id: QualityCheckId; label: string }> = [
  { id: "blur", label: "Blur check" },
  { id: "resolution", label: "Resolution check" },
  { id: "text-density", label: "Text density check" },
  { id: "background-clutter", label: "Background clutter check" },
  { id: "centering", label: "Centering check" },
  { id: "single-object", label: "Object count check" },
  { id: "ai-origin", label: "AI-origin estimate" }
];

function App() {

  const [imageState, setImageState] = useState<ImageState>({
    file: null,
    preview: null
  });

  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [preferences, setPreferences] = useState<AnalysisPreferences>(() =>
    AIService.getDefaultPreferences()
  );

  useEffect(() => {
    setReport(null);
  }, [imageState.preview, preferences]);

  const updateNumericPreference = (
    key: Exclude<keyof AnalysisPreferences, "enabledChecks">,
    value: string,
    min: number,
    max: number
  ) => {
    const parsed = Number(value);
    if (Number.isNaN(parsed)) return;

    setPreferences((prev) => ({
      ...prev,
      [key]: Math.min(max, Math.max(min, Math.round(parsed)))
    }));
  };

  const toggleCheck = (checkId: QualityCheckId) => {
    setPreferences((prev) => ({
      ...prev,
      enabledChecks: {
        ...prev.enabledChecks,
        [checkId]: !prev.enabledChecks[checkId]
      }
    }));
  };

  const analyze = async () => {
    if (!imageState.preview || loading) return;
    const img = document.getElementById("input-image") as HTMLImageElement | null;
    if (!img) return;

    try {
      setLoading(true);

      const result = await AIService.analyzeImage(img, imageState.file, preferences);
      setReport(result);
    } catch (err) {
      console.error(err);
      alert("Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-emerald-50 to-stone-100 text-slate-800">
      <div className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div
          className="pointer-events-none absolute -right-10 -top-20 -z-10 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_30%_30%,#ffd189,#e07a1d)] opacity-45 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 -z-10 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_30%_30%,#96e6db,#1f9485)] opacity-45 blur-2xl"
          aria-hidden="true"
        />

        <header className="mb-5 space-y-3">
          <p className="inline-flex rounded-full border border-emerald-700/20 bg-emerald-600/10 px-3 py-1 text-xs font-semibold tracking-[0.14em] text-emerald-800 uppercase">
            Computer Vision Playground
          </p>
          <h1 className="max-w-2xl text-4xl leading-[0.95] font-black tracking-tight text-slate-900 sm:text-5xl md:text-6xl">
            AI Image Workbench
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Upload one product photo to generate a quality score report with blur, resolution,
            text density, background clutter, centering, object count, and AI-origin estimation.
          </p>
        </header>

        <main className="grid items-start gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-900/10 bg-white/70 p-4 shadow-xl shadow-slate-900/10 backdrop-blur-sm sm:p-5">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Input</h2>
          <ImageUploader imageState={imageState} setImageState={setImageState} />

          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-900/10 bg-white/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Quality Criteria (User Input)</h3>
              <button
                className="rounded-lg border border-slate-900/15 bg-slate-900/5 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-900/10"
                type="button"
                onClick={() => setPreferences(AIService.getDefaultPreferences())}
              >
                Reset Defaults
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Min width (px)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={200}
                  max={10000}
                  value={preferences.minWidth}
                  onChange={(event) => updateNumericPreference("minWidth", event.target.value, 200, 10000)}
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Min height (px)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={200}
                  max={10000}
                  value={preferences.minHeight}
                  onChange={(event) => updateNumericPreference("minHeight", event.target.value, 200, 10000)}
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Blur threshold
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={20}
                  max={1000}
                  value={preferences.blurPassThreshold}
                  onChange={(event) => updateNumericPreference("blurPassThreshold", event.target.value, 20, 1000)}
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Max text area (%)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={1}
                  max={95}
                  value={preferences.maxTextAreaPercent}
                  onChange={(event) => updateNumericPreference("maxTextAreaPercent", event.target.value, 1, 95)}
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Max background clutter (%)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={1}
                  max={95}
                  value={preferences.maxBackgroundClutterPercent}
                  onChange={(event) =>
                    updateNumericPreference("maxBackgroundClutterPercent", event.target.value, 1, 95)
                  }
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Max center offset (%)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={1}
                  max={95}
                  value={preferences.maxCenterOffsetPercent}
                  onChange={(event) =>
                    updateNumericPreference("maxCenterOffsetPercent", event.target.value, 1, 95)
                  }
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Expected object count
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={1}
                  max={10}
                  value={preferences.expectedObjectCount}
                  onChange={(event) =>
                    updateNumericPreference("expectedObjectCount", event.target.value, 1, 10)
                  }
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                Max AI likelihood (%)
                <input
                  className="rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800"
                  type="number"
                  min={5}
                  max={95}
                  value={preferences.maxAiGeneratedPercent}
                  onChange={(event) =>
                    updateNumericPreference("maxAiGeneratedPercent", event.target.value, 5, 95)
                  }
                />
              </label>
            </div>

            <div className="grid gap-2">
              <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Enabled checks
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CHECK_OPTIONS.map((option) => (
                  <label
                    key={option.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-900/10 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                  >
                    <input
                      className="h-4 w-4 accent-emerald-700"
                      type="checkbox"
                      checked={preferences.enabledChecks[option.id]}
                      onChange={() => toggleCheck(option.id)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {imageState.preview && (
              <div className="mt-4">
                <button
                  className="inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-800/30 transition hover:-translate-y-0.5 hover:shadow-emerald-800/40 disabled:cursor-not-allowed disabled:opacity-70 disabled:saturate-75"
                  onClick={analyze}
                  disabled={loading}
                >
                {loading ? "Analyzing..." : "Generate Quality Report"}
                </button>
              </div>
          )}
          </section>

          <section className="rounded-2xl border border-slate-900/10 bg-white/70 p-4 shadow-xl shadow-slate-900/10 backdrop-blur-sm sm:p-5">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Results</h2>
          {report ? (
            <ResultPanel report={report} />
          ) : (
              <p className="rounded-xl border border-dashed border-slate-900/20 bg-white/40 p-4 text-sm leading-relaxed text-slate-600">
              Analysis output will appear here after you upload and process an image.
            </p>
          )}
          </section>
        </main>
      </div>
    </div>
  );
}

export default App;
