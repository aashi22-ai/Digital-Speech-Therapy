import React from "react";

export default function PhonemeBreakdownPill({ wordAssessments = [] }) {
  if (!Array.isArray(wordAssessments) || wordAssessments.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-black uppercase tracking-wider text-duo-neutral">
        Visual Phoneme Breakdown
      </p>
      <div className="flex flex-wrap gap-2">
        {wordAssessments.map((wa, idx) => {
          const intended = wa.intendedWord || wa.intended_word || "";
          const recognized = wa.recognizedWord || wa.recognized_word || "";
          const expected = wa.expectedPhonemes || wa.expected_phonemes || [];
          const observed = wa.observedPhonemes || wa.observed_phonemes || [];
          const events = wa.phonemeEvents || wa.phoneme_events || [];
          const hasErrors = events.some((ev) => ev.type !== "match");

          return (
            <div
              key={`${intended}-${idx}`}
              className={`rounded-2xl border-2 px-3 py-2 text-xs transition ${
                hasErrors
                  ? "bg-amber-50/70 border-amber-200"
                  : "bg-emerald-50/60 border-emerald-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-black text-duo-dark">{intended}</span>
                {recognized && recognized !== intended && (
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md">
                    Heard: &ldquo;{recognized}&rdquo;
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 font-mono text-[11px]">
                <span className="text-slate-400 mr-0.5">/</span>
                {events.length > 0 ? (
                  events.map((ev, eIdx) => {
                    if (ev.type === "match") {
                      return (
                        <span
                          key={eIdx}
                          className="px-1 rounded bg-emerald-100 text-emerald-800 font-bold"
                          title={`Matched /${ev.expected}/`}
                        >
                          {ev.expected}
                        </span>
                      );
                    }
                    if (ev.type === "substitution") {
                      return (
                        <span
                          key={eIdx}
                          className="px-1.5 rounded bg-amber-200 text-amber-950 font-black"
                          title={`Expected /${ev.expected}/, heard /${ev.observed}/`}
                        >
                          {ev.expected}→{ev.observed}
                        </span>
                      );
                    }
                    if (ev.type === "omission") {
                      return (
                        <span
                          key={eIdx}
                          className="px-1 rounded bg-red-100 text-red-700 font-bold line-through"
                          title={`Missing /${ev.expected}/`}
                        >
                          {ev.expected}
                        </span>
                      );
                    }
                    return (
                      <span
                        key={eIdx}
                        className="px-1 rounded bg-purple-100 text-purple-800 font-bold"
                        title={`Extra /${ev.observed}/`}
                      >
                        +{ev.observed}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-slate-600">{expected.join(" ")}</span>
                )}
                <span className="text-slate-400 ml-0.5">/</span>
              </div>

              {observed.length > 0 && hasErrors && (
                <p className="text-[10px] font-semibold text-slate-500 mt-1">
                  Expected /{expected.join(" ")}/ · Observed /{observed.join(" ")}/
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
