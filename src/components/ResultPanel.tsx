import React from "react";
import type { AnalysisReport } from "../types/index";

interface Props {
  report: AnalysisReport | null;
}

const ResultPanel: React.FC<Props> = ({ report }) => {
  if (!report) return null;

  const objectCount = report.objects.length;
  const aiVerdictLabel =
    report.aiOriginVerdict === "likely-ai-generated"
      ? "Likely AI-generated"
      : report.aiOriginVerdict === "inconclusive"
        ? "AI origin inconclusive"
        : "Likely camera-authored";

  const aiVerdictClasses =
    report.aiOriginVerdict === "likely-ai-generated"
      ? "border-rose-600/25 bg-rose-600/10 text-rose-800"
      : report.aiOriginVerdict === "inconclusive"
        ? "border-amber-700/25 bg-amber-600/10 text-amber-800"
        : "border-emerald-700/25 bg-emerald-600/10 text-emerald-800";

  return (
    <div className="grid gap-5">
      <section className="rounded-2xl border border-slate-900/10 bg-white/80 p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
              Quality Score Report
            </p>
            <h3 className="mt-1 text-3xl leading-none font-black text-slate-900">
              {report.qualityScore}
              <span className="text-lg font-bold text-slate-500">/100</span>
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Resolution: {report.width} x {report.height}px
            </p>
          </div>

          <div className="grid gap-2 text-right">
            <span
              className={`inline-flex w-fit justify-self-end rounded-full border px-3 py-1 text-xs font-semibold ${aiVerdictClasses}`}
            >
              {aiVerdictLabel}
            </span>
            <span className="text-xs font-semibold text-slate-600">
              AI likelihood: {report.aiGeneratedLikelihood}%
            </span>
          </div>
        </div>

        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-emerald-500 to-emerald-700 transition-all"
            style={{ width: `${report.qualityScore}%` }}
          />
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="text-base font-bold text-slate-900">Checks</h3>
        <ul className="grid gap-2">
          {report.checks.map((check) => (
            <li key={check.id} className="rounded-xl border border-slate-900/10 bg-white/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-800">{check.label}</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">{check.value}</span>
                  <span
                    className={`rounded-full px-2 py-1 text-[11px] font-semibold uppercase ${
                      check.passed
                        ? "bg-emerald-600/15 text-emerald-800"
                        : "bg-rose-600/15 text-rose-800"
                    }`}
                  >
                    {check.passed ? "Pass" : "Fail"} | {check.score}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{check.reason}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-3">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          Detected Objects
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-emerald-700/25 bg-emerald-600/10 px-1.5 text-xs font-semibold text-emerald-800">
            {objectCount}
          </span>
        </h3>

        {objectCount > 0 ? (
          <ul className="grid max-h-56 gap-2 overflow-auto">
            {report.objects.map((obj, index) => (
              <li
                className="flex items-center justify-between rounded-xl border border-slate-900/10 bg-white/70 px-3 py-2"
                key={`${obj.class}-${index}`}
              >
                <span className="font-medium text-slate-800 capitalize">{obj.class}</span>
                <span className="text-sm font-semibold text-amber-700 tabular-nums">
                  {Math.round(obj.score * 100)}%
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">No objects detected.</p>
        )}
      </section>

      <section className="grid gap-2">
        <h3 className="text-base font-bold text-slate-900">Extracted Text</h3>
        <textarea
          className="min-h-40 w-full resize-y rounded-xl border border-slate-900/15 bg-white/80 p-3 leading-relaxed text-slate-800 outline-none focus:ring-2 focus:ring-emerald-700/35"
          rows={8}
          value={report.extractedText}
          placeholder="No text detected."
          readOnly
        />
      </section>
    </div>
  );
};

export default ResultPanel;
