import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Volume2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import DuoSidebar from "../components/common/DuoSidebar";
import DuoHeader from "../components/common/DuoHeader";
import DuoMascot from "../components/mascot/DuoMascot";
import PersonalizedPracticeModal from "../components/insights/PersonalizedPracticeModal";
import {
  generateExercisesForDifficulty,
  getMySpeechInsights,
} from "../services/insightsService";
import { speakText } from "../utils/tts";

export default function SpeechInsightsPage() {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSoundFilter, setSelectedSoundFilter] = useState("all");
  const [activeExercise, setActiveExercise] = useState(null);
  const [regeneratingPhoneme, setRegeneratingPhoneme] = useState(null);

  const loadInsights = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMySpeechInsights();
      setInsights(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load your speech insights right now.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  const handleGenerateMore = async (sound) => {
    setRegeneratingPhoneme(sound.targetPhoneme);
    try {
      await generateExercisesForDifficulty(sound.targetPhoneme, [1, 2, 3, 4, 5], sound.language || "en");
      await loadInsights();
    } catch (err) {
      setError(err.response?.data?.message || "Could not refresh personalized exercises.");
    } finally {
      setRegeneratingPhoneme(null);
    }
  };

  const activeSounds = insights?.frequentlyMispronouncedSounds || [];
  const substitutionPatterns = insights?.substitutionPatterns || [];
  const wordsNeedingPractice = insights?.wordsNeedingPractice || [];
  const improvedSounds = insights?.recentlyImprovedSounds || [];
  const chartData = insights?.improvementOverTime || [];
  const recommendedExercises = (insights?.recommendedExercises || []).filter((ex) =>
    selectedSoundFilter === "all" ? true : ex.targetPhoneme === selectedSoundFilter
  );

  return (
    <div className="min-h-screen bg-white flex flex-col md:flex-row select-none">
      <DuoSidebar />

      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-8">
        <DuoHeader />

        <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Personalized Articulation Coach</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">MY SPEECH INSIGHTS</h1>
              <p className="text-xs sm:text-sm font-medium text-slate-300 max-w-xl">
                Real phoneme-level observations from your spoken recordings, recurring sound
                patterns, and adaptive 5-level practice drills tailored for your voice.
              </p>
            </div>

            <button
              type="button"
              onClick={loadInsights}
              className="self-start sm:self-center px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-black uppercase tracking-wider flex items-center gap-2 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh Insights</span>
            </button>
          </div>

          {error && (
            <div className="bg-red-50 border-2 border-red-200 text-duo-red-dark text-xs font-bold p-4 rounded-2xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="border-2 border-duo-gray rounded-3xl p-12 flex flex-col items-center justify-center space-y-3">
              <DuoMascot mood="thinking" size="md" message="Analyzing your speech phoneme history..." />
            </div>
          ) : (
            <>
              {/* Real Confidence & Assessment Overview Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-slate-50 border-2 border-duo-gray rounded-2xl p-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-duo-neutral">
                    Assessed Recordings
                  </p>
                  <p className="text-2xl font-black text-duo-dark mt-1">
                    {insights?.totalAssessments || 0}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    {insights?.reliableAssessments || 0} reliable ·{" "}
                    {insights?.uncertainAssessments || 0} noisy/uncertain
                  </p>
                </div>

                <div className="bg-slate-50 border-2 border-duo-gray rounded-2xl p-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-duo-neutral">
                    Assessment Confidence
                  </p>
                  <p className="text-2xl font-black text-duo-blue mt-1">
                    {insights?.totalAssessments > 0
                      ? `${Math.round((insights?.averageConfidence || 0) * 100)}%`
                      : "—"}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    Based on acoustic clarity &amp; SNR
                  </p>
                </div>

                <div className="bg-amber-50/70 border-2 border-amber-200 rounded-2xl p-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                    Focus Sound Patterns
                  </p>
                  <p className="text-2xl font-black text-amber-900 mt-1">{activeSounds.length}</p>
                  <p className="text-[11px] font-semibold text-amber-700 mt-0.5">
                    Verified across multiple words
                  </p>
                </div>

                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl p-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-emerald-800">
                    Recently Improved
                  </p>
                  <p className="text-2xl font-black text-emerald-900 mt-1">{improvedSounds.length}</p>
                  <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                    Sounds reaching mastery
                  </p>
                </div>
              </div>

              {/* Friendly Active Pattern Coaching Callouts */}
              {activeSounds.length > 0 && (
                <div className="space-y-3">
                  {activeSounds.map((sound) => (
                    <div
                      key={sound._id}
                      className="rounded-3xl border-2 border-duo-yellow bg-amber-50/60 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
                    >
                      <div className="space-y-2 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-duo-yellow text-slate-900 text-[11px] font-black uppercase">
                            Focus Sound: /{sound.targetPhoneme}/ ({sound.soundLabel})
                          </span>
                          {sound.topSubstitute && (
                            <span className="px-2.5 py-0.5 rounded-full bg-white border border-amber-300 text-[11px] font-mono font-black text-amber-900">
                              Pattern: /{sound.targetPhoneme}/ → /{sound.topSubstitute}/
                            </span>
                          )}
                          <span className="text-[11px] font-bold text-slate-500">
                            Confidence: {Math.round((sound.averageConfidence || 0) * 100)}%
                          </span>
                        </div>

                        <p className="text-sm sm:text-base font-black text-duo-dark leading-snug">
                          {sound.friendlyMessage}
                        </p>

                        {sound.articulationTip?.tonguePlacement && (
                          <div className="text-xs text-slate-700 bg-white/85 rounded-2xl p-3 border border-amber-200 space-y-1">
                            <p>
                              <strong className="text-amber-900">Tongue Placement:</strong>{" "}
                              {sound.articulationTip.tonguePlacement}
                            </p>
                            {sound.articulationTip.airflow && (
                              <p>
                                <strong className="text-amber-900">Airflow:</strong>{" "}
                                {sound.articulationTip.airflow}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const firstEx = recommendedExercises.find(
                              (e) => e.targetPhoneme === sound.targetPhoneme && e.status !== "completed"
                            ) || recommendedExercises.find((e) => e.targetPhoneme === sound.targetPhoneme);
                            if (firstEx) setActiveExercise(firstEx);
                          }}
                          className="btn-duo-yellow py-2.5 px-4 text-xs"
                        >
                          <Mic className="w-4 h-4" />
                          <span>Practice Level {sound.currentLevel}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty / Early State Guidance */}
              {!insights?.hasSufficientData && (
                <div className="border-2 border-duo-gray rounded-3xl p-8 text-center space-y-4 bg-slate-50/50">
                  <DuoMascot
                    mood="encouraging"
                    size="md"
                    className="justify-center"
                    message="Speak a few lessons on your Learning Path! Once I gather enough clear audio recordings, I'll map your sound strengths and build custom drills here."
                  />
                  <p className="text-xs font-bold text-slate-500 max-w-md mx-auto">
                    To avoid jumping to conclusions from one slip or background mic noise, Duo Speech
                    analyzes multiple reliable attempts across different words before flagging a focus
                    sound.
                  </p>
                </div>
              )}

              {/* Main Analytics Grid: Substitution Patterns + Improvement Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Substitution Patterns & Frequently Mispronounced Sounds */}
                <div className="border-2 border-duo-gray rounded-3xl p-5 space-y-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black uppercase tracking-wider text-duo-dark flex items-center gap-2">
                      <Activity className="w-4 h-4 text-duo-orange" />
                      <span>Possible Phoneme Substitution Patterns</span>
                    </h2>
                  </div>

                  {substitutionPatterns.length === 0 ? (
                    <p className="text-xs font-semibold text-slate-400 py-6 text-center">
                      No recurring phoneme substitutions detected yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {substitutionPatterns.map((pat, idx) => (
                        <div
                          key={`${pat.targetPhoneme}-${pat.observedPhoneme}-${idx}`}
                          className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-sm px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950">
                                /{pat.targetPhoneme}/ → /{pat.observedPhoneme}/
                              </span>
                              <span className="text-xs font-black text-duo-dark">
                                {pat.soundLabel}
                              </span>
                            </div>
                            {pat.exampleWords?.length > 0 && (
                              <p className="text-[11px] font-semibold text-slate-500">
                                Observed in: {pat.exampleWords.join(", ")}
                              </p>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-sm font-black text-duo-dark">{pat.count}x</p>
                            <p className="text-[10px] font-bold text-slate-500">
                              {Math.round(pat.averageConfidence * 100)}% conf.
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Monitoring sounds (insufficient evidence yet) */}
                  {insights?.monitoringSounds?.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <p className="text-[10px] font-black uppercase text-slate-400">
                        Monitoring (Collecting more attempts)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {insights.monitoringSounds.map((ms) => (
                          <span
                            key={ms.targetPhoneme}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600"
                          >
                            /{ms.targetPhoneme}/ · {ms.errorOccurrences} occurrence(s)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Improvement Over Time Chart */}
                <div className="border-2 border-duo-gray rounded-3xl p-5 space-y-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black uppercase tracking-wider text-duo-dark flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-600" />
                      <span>Pronunciation Improvement Over Time</span>
                    </h2>
                  </div>

                  {chartData.length === 0 ? (
                    <p className="text-xs font-semibold text-slate-400 py-10 text-center">
                      Complete clear speech recordings to chart your real phoneme clarity over time.
                    </p>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData}>
                          <defs>
                            <linearGradient id="phonemeAccGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ffc800" stopOpacity={0.55} />
                              <stop offset="95%" stopColor="#ffc800" stopOpacity={0.05} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748b" }} />
                          <Tooltip
                            formatter={(val, name) => [
                              `${val}%`,
                              name === "pronunciationScore" ? "Phoneme Accuracy" : "Confidence",
                            ]}
                          />
                          <Area
                            type="monotone"
                            dataKey="pronunciationScore"
                            stroke="#e5a500"
                            strokeWidth={3}
                            fillOpacity={1}
                            fill="url(#phonemeAccGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Words That Need More Practice */}
              {wordsNeedingPractice.length > 0 && (
                <div className="border-2 border-duo-gray rounded-3xl p-5 space-y-4 bg-white">
                  <h2 className="text-sm font-black uppercase tracking-wider text-duo-dark">
                    Words That Need More Practice
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {wordsNeedingPractice.map((item) => (
                      <div
                        key={item.word}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-base text-duo-dark capitalize">
                              {item.word}
                            </span>
                            <button
                              type="button"
                              onClick={() => speakText(item.word, "en", true)}
                              className="p-1 rounded-lg bg-white border border-slate-200 text-duo-blue hover:bg-blue-50"
                              title="Listen slowly"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="font-mono text-[11px] text-slate-600 truncate">
                            Expected: /{(item.expectedPhonemes || []).join(" ")}/
                          </p>
                          {item.observedPhonemes?.length > 0 && (
                            <p className="font-mono text-[11px] text-amber-800 truncate">
                              Observed: /{item.observedPhonemes.join(" ")}/
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] font-black px-2 py-1 rounded-xl bg-amber-100 text-amber-900 shrink-0">
                          {item.attemptCount}x
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommended Personalized Exercises (5-Level Path) */}
              <div className="border-2 border-duo-gray rounded-3xl p-5 space-y-4 bg-white">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-wider text-duo-dark">
                      Recommended Personalized Exercises
                    </h2>
                    <p className="text-xs font-semibold text-slate-500">
                      Progressive Level 1–5 curriculum tailored dynamically to your detected sounds.
                    </p>
                  </div>

                  {activeSounds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedSoundFilter("all")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                          selectedSoundFilter === "all"
                            ? "bg-duo-yellow text-slate-900"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        All Sounds
                      </button>
                      {activeSounds.map((s) => (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => setSelectedSoundFilter(s.targetPhoneme)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                            selectedSoundFilter === s.targetPhoneme
                              ? "bg-duo-yellow text-slate-900"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          /{s.targetPhoneme}/ ({s.soundLabel})
                        </button>
                      ))}
                      {activeSounds[0] && (
                        <button
                          type="button"
                          onClick={() => handleGenerateMore(activeSounds[0])}
                          disabled={Boolean(regeneratingPhoneme)}
                          className="px-3 py-1.5 rounded-xl text-xs font-black bg-duo-blue text-white hover:brightness-105 transition"
                        >
                          {regeneratingPhoneme ? "Generating..." : "Refresh Set"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {recommendedExercises.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-400 py-6 text-center">
                    Personalized exercises appear automatically once a recurring speech pattern is
                    identified across multiple reliable attempts.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {recommendedExercises.map((ex) => {
                      const done = ex.status === "completed";
                      return (
                        <button
                          key={ex._id}
                          type="button"
                          onClick={() => setActiveExercise(ex)}
                          className={`text-left rounded-2xl border-2 p-4 transition hover:-translate-y-0.5 flex items-center justify-between gap-3 ${
                            done
                              ? "border-emerald-200 bg-emerald-50/40"
                              : "border-duo-gray bg-slate-50/50 hover:border-duo-yellow-dark"
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                                  done
                                    ? "bg-emerald-500 text-white"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                Level {ex.level} · {ex.exerciseType}
                              </span>
                              {ex.bestScore > 0 && (
                                <span className="text-[11px] font-black text-emerald-700">
                                  Best: {ex.bestScore}%
                                </span>
                              )}
                            </div>
                            <p className="font-black text-sm text-duo-dark truncate">{ex.title}</p>
                            <p className="text-xs font-semibold text-slate-500 truncate">
                              &ldquo;{ex.targetText}&rdquo;
                            </p>
                          </div>

                          <div className="shrink-0 flex items-center gap-1 text-xs font-black text-duo-blue">
                            {done ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                            ) : (
                              <>
                                <span>Practice</span>
                                <ChevronRight className="w-4 h-4" />
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recently Improved Sounds */}
              {improvedSounds.length > 0 && (
                <div className="border-2 border-emerald-200 bg-emerald-50/40 rounded-3xl p-5 space-y-3">
                  <h2 className="text-sm font-black uppercase tracking-wider text-emerald-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <span>Recently Improved Sounds</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {improvedSounds.map((item) => (
                      <div
                        key={item._id}
                        className="bg-white rounded-2xl border border-emerald-200 p-4 flex items-center justify-between"
                      >
                        <div>
                          <p className="font-black text-sm text-duo-dark">
                            /{item.targetPhoneme}/ · {item.soundLabel}
                          </p>
                          <p className="text-[11px] font-bold uppercase text-emerald-700 mt-0.5">
                            {item.status === "mastered" ? "Mastered" : "Strong Improvement"}
                          </p>
                        </div>
                        <span className="text-lg font-black text-emerald-600">
                          {item.currentAccuracy}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {activeExercise && (
        <PersonalizedPracticeModal
          exercise={activeExercise}
          onClose={() => {
            setActiveExercise(null);
            loadInsights();
          }}
          onCompleted={() => loadInsights()}
        />
      )}
    </div>
  );
}
