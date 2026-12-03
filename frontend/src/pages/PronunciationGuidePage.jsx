import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Mic,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import DuoSidebar from "../components/common/DuoSidebar";
import DuoHeader from "../components/common/DuoHeader";
import DuoMascot from "../components/mascot/DuoMascot";
import PhonemeBreakdownPill from "../components/insights/PhonemeBreakdownPill";
import api from "../services/api";
import {
  assessGuideWord,
  getGuideRecommendations,
  getSavedWords,
  lookupWordGuide,
  removeSavedWord,
  saveWordForPractice,
} from "../services/guideService";
import { prefetchSpeech, speakText, stopSpeech } from "../utils/tts";
import { playClickSound, playErrorSound, playSuccessSound } from "../utils/soundEffects";

const QUICK_WORDS = ["Pizza", "Three", "Schedule", "Comfortable", "Think", "Vegetable"];

export default function PronunciationGuidePage() {
  const [query, setQuery] = useState("Pizza");
  const [language, setLanguage] = useState("en");
  const [guideData, setGuideData] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  // Personalized recommendations from previous assessment history
  const [recsData, setRecsData] = useState(null);
  const [recsLoading, setRecsLoading] = useState(true);
  const [recsOffset, setRecsOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  // Saved words list
  const [savedWords, setSavedWords] = useState([]);
  const [savingWord, setSavingWord] = useState(false);

  // Independent audio recording & assessment studio state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [audioURL, setAudioURL] = useState(null);
  const [assessing, setAssessing] = useState(false);
  const [recordError, setRecordError] = useState("");
  const [assessmentResult, setAssessmentResult] = useState(null);
  const [speakingMode, setSpeakingMode] = useState(null);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const secondsRef = useRef(0);
  const streamRef = useRef(null);
  const studioRef = useRef(null);

  const isUnsupportedBrowser =
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function" ||
    typeof window.MediaRecorder === "undefined";

  const performLookup = async (targetWord, lang = language, scrollTop = false, attempt = 0) => {
    const clean = (targetWord || "").trim();
    if (!clean) return;
    setQuery(clean);
    setSearching(true);
    setSearchError("");
    setAssessmentResult(null);
    setRecordedBlob(null);
    setAudioURL(null);
    setRecordError("");

    try {
      const data = await lookupWordGuide(clean, lang);
      setGuideData(data);
      if (data?.word) {
        prefetchSpeech(data.word, lang);
      }
      if (scrollTop && studioRef.current) {
        studioRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (err) {
      const status = err.response?.status;
      if ((status === 503 || status === 502 || !err.response) && attempt < 1) {
        setTimeout(() => {
          performLookup(clean, lang, scrollTop, attempt + 1);
        }, 2500);
        return;
      }
      setSearchError(
        err.response?.data?.message || "Could not look up that word right now. Please try again."
      );
    } finally {
      setSearching(false);
    }
  };

  const loadRecommendations = async (offsetVal = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setRecsLoading(true);

    try {
      const data = await getGuideRecommendations(offsetVal, 6);
      if (append && recsData?.groups) {
        // Append newly discovered words to existing phoneme groups
        const mergedGroups = recsData.groups.map((grp) => {
          const nextGrp = (data.groups || []).find(
            (g) => g.target_phoneme === grp.target_phoneme
          );
          if (!nextGrp) return grp;
          const existingWords = new Set(grp.words.map((w) => w.word));
          const fresh = (nextGrp.words || []).filter((w) => !existingWords.has(w.word));
          return {
            ...grp,
            has_more: nextGrp.has_more,
            words: [...grp.words, ...fresh],
          };
        });
        setRecsData({ ...data, groups: mergedGroups });
      } else {
        setRecsData(data);
      }
    } catch {
      // Keep graceful empty state
    } finally {
      setRecsLoading(false);
      setLoadingMore(false);
    }
  };

  const loadSaved = async () => {
    try {
      const list = await getSavedWords();
      setSavedWords(Array.isArray(list) ? list : []);
    } catch {
      setSavedWords([]);
    }
  };

  useEffect(() => {
    api.get("/health?warmup=1").catch(() => {});
    performLookup("Pizza", "en");
    loadRecommendations(0, false);
    loadSaved();

    return () => {
      stopSpeech();
      clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    playClickSound();
    performLookup(query, language);
  };

  const handleListen = (wordText, slow = false) => {
    if (!wordText) return;
    playClickSound();
    const mode = slow ? "slow" : "normal";
    speakText(wordText, language, slow, {
      onLoading: () => setSpeakingMode(mode),
      onStart: () => setSpeakingMode(mode),
      onEnd: () => setSpeakingMode(null),
    });
  };

  const handleSaveWord = async (wordPayload) => {
    const cleanW = (wordPayload?.word || "").toLowerCase();
    if (!cleanW) return;
    playClickSound();
    setSavingWord(true);
    try {
      const existing = savedWords.find((s) => s.word === cleanW && s.language === language);
      if (existing) {
        await removeSavedWord(existing._id);
        setSavedWords((prev) => prev.filter((s) => s._id !== existing._id));
        if (guideData?.word?.toLowerCase() === cleanW) {
          setGuideData((prev) => ({ ...prev, isSaved: false, savedRecord: null }));
        }
      } else {
        const saved = await saveWordForPractice({
          word: cleanW,
          language,
          ipa: wordPayload.ipa || "",
          phonemes: wordPayload.phonemes || [],
          syllableCount: wordPayload.syllable_count || wordPayload.syllableCount || 1,
          targetPhoneme: wordPayload.targetPhoneme || wordPayload.phonemes?.[0] || "",
        });
        setSavedWords((prev) => [saved, ...prev.filter((s) => s.word !== cleanW)]);
        if (guideData?.word?.toLowerCase() === cleanW) {
          setGuideData((prev) => ({ ...prev, isSaved: true, savedRecord: saved }));
        }
        // Reflect saved flag inside recommendations too
        setRecsData((prev) =>
          prev
            ? {
                ...prev,
                groups: (prev.groups || []).map((g) => ({
                  ...g,
                  words: g.words.map((w) => (w.word === cleanW ? { ...w, isSaved: true } : w)),
                })),
              }
            : prev
        );
      }
    } finally {
      setSavingWord(false);
    }
  };

  const handleStartRecording = async () => {
    if (isUnsupportedBrowser) {
      setRecordError(
        "Audio recording is not supported in this browser. Please try Chrome, Edge, Firefox, or Safari."
      );
      return;
    }
    stopSpeech();
    setSpeakingMode(null);
    playClickSound();
    setRecordError("");
    setAssessmentResult(null);
    setRecordedBlob(null);
    setAudioURL(null);
    secondsRef.current = 0;
    setRecordingSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      let mimeType = "audio/webm";
      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
        mimeType = "audio/webm;codecs=opus";
      } else if (MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")) {
        mimeType = "audio/ogg;codecs=opus";
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        clearInterval(timerRef.current);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        if (secondsRef.current < 1) {
          setRecordError("Recording was too brief. Hold for at least 1 second while speaking the word.");
          return;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        setAudioURL(URL.createObjectURL(blob));
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setRecordingSeconds(secondsRef.current);
        if (secondsRef.current >= 8 && recorder.state === "recording") {
          recorder.requestData();
          recorder.stop();
          setIsRecording(false);
        }
      }, 1000);
    } catch {
      setRecordError("Microphone permission denied. Please enable mic access in your browser settings.");
    }
  };

  const handleStopRecording = () => {
    playClickSound();
    clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.requestData();
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleAssessWord = async () => {
    if (!recordedBlob || !guideData?.word) return;
    if (localStorage.getItem("token") === "demo-session-token") {
      setRecordError(
        "Audio phoneme assessment requires a signed-in account. Please sign up or log in to record and analyze your voice."
      );
      return;
    }

    playClickSound();
    setAssessing(true);
    setRecordError("");
    try {
      const data = await assessGuideWord(guideData.word, language, recordedBlob);
      setAssessmentResult(data.assessment);
      const score = Math.round(data.assessment?.pronunciation_score || 0);
      if (data.assessment?.is_reliable && score >= 75) {
        playSuccessSound();
      } else {
        playErrorSound();
      }
      // Refresh personalized recommendations & saved word stats after assessment
      loadRecommendations(0, false);
      loadSaved();
    } catch (err) {
      setRecordError(
        err.response?.data?.message || "Could not assess pronunciation right now. Please try again."
      );
    } finally {
      setAssessing(false);
    }
  };

  const handleDiscoverMore = () => {
    const nextOffset = recsOffset + 6;
    setRecsOffset(nextOffset);
    loadRecommendations(nextOffset, true);
  };

  const assessmentScore = Math.round(assessmentResult?.pronunciation_score || 0);
  const isCurrentSaved = Boolean(
    guideData?.isSaved ||
      savedWords.some(
        (s) =>
          s.word === (guideData?.word || "").toLowerCase() &&
          (s.language || "en") === language
      )
  );

  return (
    <div className="min-h-screen bg-white flex flex-col md:flex-row select-none">
      <DuoSidebar />

      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-8">
        <DuoHeader />

        <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
          {/* Header Banner (matching History / Quests / Leaderboard aesthetic) */}
          <div className="bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 rounded-3xl p-6 text-slate-900 shadow-md flex items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-slate-800/80">
                Independent Word Practice Studio
              </span>
              <h1 className="text-2xl sm:text-3xl font-black">Pronunciation Guide</h1>
              <p className="text-xs sm:text-sm font-bold text-slate-900/85 max-w-xl">
                Search any word to inspect its verified IPA transcription, syllable breakdown,
                articulation cues, and test your voice anytime without following a course.
              </p>
            </div>
            <div className="w-16 h-16 bg-white/35 rounded-2xl hidden sm:flex items-center justify-center shrink-0">
              <BookOpen className="w-8 h-8 text-slate-900" />
            </div>
          </div>

          {/* Search Bar & Quick Chips */}
          <form
            onSubmit={handleSearchSubmit}
            className="bg-slate-50 border-2 border-duo-gray rounded-3xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search any word (e.g., Pizza, Three, Schedule, Comfortable)..."
                  className="w-full bg-white border-2 border-duo-gray rounded-2xl pl-11 pr-4 py-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                />
              </div>

              <select
                value={language}
                onChange={(e) => {
                  const nextLang = e.target.value;
                  setLanguage(nextLang);
                  if (query.trim()) performLookup(query, nextLang);
                }}
                className="bg-white border-2 border-duo-gray rounded-2xl px-4 py-3 text-xs font-black uppercase text-duo-dark focus:outline-none focus:border-duo-blue cursor-pointer"
                aria-label="Dictionary language"
              >
                <option value="en">🇺🇸 English (Full IPA)</option>
                <option value="es">🇪🇸 Spanish</option>
                <option value="fr">🇫🇷 French</option>
                <option value="de">🇩🇪 German</option>
                <option value="hi">🇮🇳 Hindi</option>
              </select>

              <button
                type="submit"
                disabled={searching}
                className="btn-duo-yellow text-slate-900 px-6 py-3 text-xs shrink-0"
              >
                {searching ? "SEARCHING..." : "LOOK UP WORD"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-black uppercase text-duo-neutral">Try:</span>
              {QUICK_WORDS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => performLookup(w, language)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition ${
                    guideData?.word?.toLowerCase() === w.toLowerCase()
                      ? "bg-duo-yellow/30 border-duo-yellow-dark text-amber-950 font-black"
                      : "bg-white border-duo-gray text-duo-dark hover:bg-slate-100"
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </form>

          {searchError && (
            <div className="bg-red-50 border-2 border-red-200 text-duo-red-dark text-xs font-bold p-4 rounded-2xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {/* Word Dictionary Card + Independent Mic Practice Studio */}
          <div ref={studioRef}>
            {searching ? (
              <div className="border-2 border-duo-gray rounded-3xl p-10 flex flex-col items-center justify-center">
                <DuoMascot mood="thinking" size="md" message="Looking up verified dictionary phonetics..." />
              </div>
            ) : guideData ? (
              guideData.found ? (
                <div className="border-2 border-duo-gray rounded-3xl p-6 bg-white shadow-xs space-y-6">
                  {/* Top Word Title + IPA + Save & Audio Actions */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-slate-100 pb-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-duo-blue border border-blue-200">
                          {guideData.source}
                        </span>
                        {guideData.syllable_count > 0 && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                            {guideData.syllable_count}{" "}
                            {guideData.syllable_count === 1 ? "Syllable" : "Syllables"}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-baseline gap-4">
                        <h2 className="text-3xl sm:text-4xl font-black text-duo-dark capitalize">
                          {guideData.word}
                        </h2>
                        {guideData.ipa && (
                          <span className="font-mono text-xl sm:text-2xl font-bold text-duo-blue bg-blue-50/70 px-3 py-1 rounded-2xl border border-blue-200">
                            {guideData.ipa}
                          </span>
                        )}
                      </div>

                      {guideData.alternate_ipas?.length > 0 && (
                        <p className="text-xs font-semibold text-slate-500 font-mono">
                          Alternate: {guideData.alternate_ipas.join(" · ")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleListen(guideData.word, false)}
                        className={`btn-duo-blue py-2.5 px-4 text-xs ${
                          speakingMode === "normal" ? "ring-4 ring-duo-blue/30 animate-pulse" : ""
                        }`}
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>{speakingMode === "normal" ? "Playing..." : "Listen"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleListen(guideData.word, true)}
                        className={`btn-duo-gray py-2.5 px-4 text-xs ${
                          speakingMode === "slow" ? "ring-4 ring-duo-yellow/40 animate-pulse" : ""
                        }`}
                      >
                        <span>🐢 {speakingMode === "slow" ? "Playing..." : "Slow"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={savingWord}
                        onClick={() => handleSaveWord(guideData)}
                        className={`py-2.5 px-4 rounded-2xl border-2 border-b-4 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition ${
                          isCurrentSaved
                            ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                            : "bg-white border-duo-gray text-duo-dark hover:bg-slate-50"
                        }`}
                      >
                        {isCurrentSaved ? (
                          <>
                            <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-4 h-4" />
                            <span>Save Word</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Syllable Breakdown */}
                  {guideData.syllables?.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-black uppercase tracking-wider text-duo-neutral">
                        Syllable Breakdown (ˈ marks primary stress)
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        {guideData.syllables.map((syll, sIdx) => (
                          <div
                            key={sIdx}
                            className={`rounded-2xl border-2 px-4 py-2 text-center ${
                              syll.stress === 1
                                ? "bg-amber-50 border-duo-yellow text-amber-950"
                                : "bg-slate-50 border-slate-200 text-slate-700"
                            }`}
                          >
                            <p className="font-mono text-base font-black">{syll.ipa}</p>
                            <p className="text-[10px] font-bold uppercase text-slate-500">
                              {syll.stress === 1
                                ? "Primary Stress"
                                : syll.stress === 2
                                ? "Secondary Stress"
                                : "Unstressed"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Articulation Instructions & Common Mistakes Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-blue-50/50 border-2 border-blue-200 rounded-2xl p-4 space-y-3">
                      <h3 className="text-xs font-black uppercase tracking-wider text-duo-blue">
                        Articulation Instructions
                      </h3>
                      <div className="space-y-2.5">
                        {(guideData.articulation_instructions || []).map((inst, idx) => (
                          <div key={idx} className="bg-white rounded-xl p-3 border border-blue-100 space-y-1 text-xs">
                            <p className="font-black text-duo-dark">
                              /{inst.phoneme}/ — {inst.sound_label}
                            </p>
                            <p className="text-slate-600">
                              <strong>Placement:</strong> {inst.tongue_placement}
                            </p>
                            <p className="text-slate-600">
                              <strong>Airflow:</strong> {inst.airflow}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-amber-50/50 border-2 border-amber-200 rounded-2xl p-4 space-y-3">
                      <h3 className="text-xs font-black uppercase tracking-wider text-amber-900">
                        Common Pronunciation Mistakes
                      </h3>
                      <ul className="space-y-2">
                        {(guideData.common_mistakes || []).map((mistake, idx) => (
                          <li
                            key={idx}
                            className="bg-white rounded-xl p-3 border border-amber-100 text-xs font-semibold text-slate-700 leading-relaxed flex items-start gap-2"
                          >
                            <span className="text-amber-600 font-black">•</span>
                            <span>{mistake}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Independent Practice Microphone Section */}
                  <div className="bg-slate-50 border-2 border-duo-gray rounded-2xl p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-black text-duo-dark uppercase tracking-wider">
                          Practice &amp; Assess &ldquo;{guideData.word}&rdquo;
                        </h3>
                        <p className="text-xs font-semibold text-slate-500">
                          Record your voice for real audio-based phoneme feedback (no lesson required).
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        {isRecording ? (
                          <button
                            type="button"
                            onClick={handleStopRecording}
                            className="px-5 py-3 rounded-2xl bg-duo-red border-b-4 border-duo-red-dark text-white text-xs font-black uppercase flex items-center gap-2 animate-pulse"
                          >
                            <Square className="w-4 h-4 fill-white" />
                            <span>Stop ({recordingSeconds}s)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleStartRecording}
                            disabled={assessing}
                            className="btn-duo-blue py-3 px-5 text-xs"
                          >
                            <Mic className="w-4 h-4" />
                            <span>Record Pronunciation</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {recordError && (
                      <div className="bg-red-50 border border-red-200 text-duo-red-dark text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{recordError}</span>
                      </div>
                    )}

                    {audioURL && !isRecording && !assessmentResult && (
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-duo-gray">
                        <audio controls src={audioURL} className="h-9 w-64" />
                        <button
                          type="button"
                          onClick={handleAssessWord}
                          disabled={assessing}
                          className="btn-duo-yellow py-2.5 px-5 text-xs"
                        >
                          {assessing ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Analyzing Audio...</span>
                            </>
                          ) : (
                            <span>Check My Pronunciation</span>
                          )}
                        </button>
                      </div>
                    )}

                    {assessmentResult && (
                      <div className="bg-white rounded-2xl border-2 border-duo-gray p-4 space-y-3">
                        {!assessmentResult.supported ? (
                          <div className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                            {assessmentResult.message}
                          </div>
                        ) : !assessmentResult.is_reliable ? (
                          <div className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                            <div>
                              <p>
                                Assessment Uncertain (Confidence:{" "}
                                {Math.round((assessmentResult.confidence || 0) * 100)}%)
                              </p>
                              <p className="font-medium mt-0.5">{assessmentResult.message}</p>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2
                                className={`w-6 h-6 ${
                                  assessmentScore >= 75 ? "text-emerald-600" : "text-amber-600"
                                }`}
                              />
                              <div>
                                <p className="text-sm font-black text-duo-dark">
                                  {assessmentScore >= 75
                                    ? `Clear pronunciation! (${assessmentScore}%)`
                                    : `Keep practicing! (${assessmentScore}%)`}
                                </p>
                                <p className="text-xs font-semibold text-slate-500">
                                  Heard: &ldquo;{assessmentResult.recognized_transcript || "—"}&rdquo; ·
                                  Assessment Confidence:{" "}
                                  {Math.round((assessmentResult.confidence || 0) * 100)}%
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAssessmentResult(null);
                                setRecordedBlob(null);
                                setAudioURL(null);
                              }}
                              className="btn-duo-gray py-1.5 px-3 text-xs"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Retry</span>
                            </button>
                          </div>
                        )}

                        <PhonemeBreakdownPill wordAssessments={assessmentResult.word_assessments} />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="border-2 border-amber-200 bg-amber-50/50 rounded-3xl p-6 text-center space-y-3">
                  <p className="font-black text-base text-duo-dark">
                    &ldquo;{guideData.word}&rdquo; not in verified dictionary
                  </p>
                  <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto">
                    {guideData.message}
                  </p>
                </div>
              )
            ) : null}
          </div>

          {/* PERSONALIZED WORD RECOMMENDATIONS (Based on Real Past Assessments) */}
          <section className="border-2 border-duo-gray rounded-3xl p-6 bg-white space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-duo-dark uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-duo-yellow-dark" />
                  <span>Personalized Word Recommendations</span>
                </h2>
                <p className="text-xs font-semibold text-slate-500">
                  Words sharing the exact sounds you struggled with in your previous pronunciation
                  assessments.
                </p>
              </div>
            </div>

            {recsLoading ? (
              <p className="text-xs font-bold text-slate-400 py-4">
                Checking your assessment history for target sound matches...
              </p>
            ) : !recsData?.hasIdentifiedDifficulties || recsData.groups?.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-xs font-semibold text-slate-600">
                {recsData?.message ||
                  "No recurring sound difficulties identified from your recordings yet. Search any word above or record practice attempts to unlock sound-targeted word recommendations."}
              </div>
            ) : (
              <div className="space-y-5">
                {recsData.groups.map((grp) => (
                  <div
                    key={grp.target_phoneme}
                    className="rounded-2xl border-2 border-amber-200 bg-amber-50/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-duo-yellow text-slate-900 text-[11px] font-black uppercase">
                            Target /{grp.target_phoneme}/ · {grp.sound_label}
                          </span>
                          {grp.top_substitute && (
                            <span className="font-mono text-xs font-black text-amber-900">
                              /{grp.target_phoneme}/ → /{grp.top_substitute}/
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-600">
                          Recommended from your assessments ({grp.errorOccurrences} observed errors
                          {grp.struggleExamples?.length > 0
                            ? `, e.g. ${grp.struggleExamples.join(", ")}`
                            : ""}
                          ) · {grp.articulation_cue}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {grp.words.map((wObj) => (
                        <div
                          key={wObj.word}
                          className="bg-white rounded-2xl border-2 border-duo-gray p-3.5 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-black text-base text-duo-dark capitalize">
                                {wObj.word}
                              </p>
                              <p className="font-mono text-xs text-duo-blue">{wObj.ipa}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleListen(wObj.word, false)}
                              className="p-2 rounded-xl bg-blue-50 text-duo-blue hover:bg-blue-100 transition"
                              title={`Listen to ${wObj.word}`}
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => performLookup(wObj.word, "en", true)}
                              className="flex-1 btn-duo-yellow py-1.5 px-3 text-[11px]"
                            >
                              <Mic className="w-3.5 h-3.5" />
                              <span>Practice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveWord({
                                  ...wObj,
                                  targetPhoneme: grp.target_phoneme,
                                })
                              }
                              className={`p-2 rounded-xl border-2 text-xs font-bold transition ${
                                wObj.isSaved
                                  ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                                  : "bg-slate-50 border-duo-gray text-slate-600 hover:bg-slate-100"
                              }`}
                              title={wObj.isSaved ? "Saved" : "Save for later practice"}
                            >
                              {wObj.isSaved ? (
                                <BookmarkCheck className="w-4 h-4" />
                              ) : (
                                <Bookmark className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {grp.has_more && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleDiscoverMore}
                          disabled={loadingMore}
                          className="btn-duo-gray py-2 px-4 text-xs"
                        >
                          {loadingMore
                            ? "Discovering more words..."
                            : `Discover Additional /${grp.target_phoneme}/ Words`}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* SAVED DIFFICULT WORDS FOR LATER PRACTICE */}
          <section className="border-2 border-duo-gray rounded-3xl p-6 bg-white space-y-4">
            <h2 className="text-base font-black text-duo-dark uppercase tracking-wider flex items-center gap-2">
              <BookmarkCheck className="w-5 h-5 text-emerald-600" />
              <span>Saved Words for Practice ({savedWords.length})</span>
            </h2>

            {savedWords.length === 0 ? (
              <p className="text-xs font-semibold text-slate-400 py-3">
                Bookmark any searched or recommended word above to build your personal practice list.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {savedWords.map((sw) => (
                  <div
                    key={sw._id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-black text-sm text-duo-dark capitalize truncate">
                        {sw.word}
                      </p>
                      <p className="font-mono text-[11px] text-duo-blue truncate">{sw.ipa}</p>
                      {sw.bestScore !== null && sw.bestScore !== undefined && (
                        <p className="text-[10px] font-bold text-emerald-700">
                          Best score: {sw.bestScore}% ({sw.attemptsCount} tries)
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleListen(sw.word, false)}
                        className="p-2 rounded-xl bg-white border border-slate-200 text-duo-blue hover:bg-blue-50"
                        title="Listen"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => performLookup(sw.word, sw.language || "en", true)}
                        className="p-2 rounded-xl bg-duo-yellow text-slate-900 hover:brightness-105"
                        title="Practice"
                      >
                        <Mic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveWord(sw)}
                        className="p-2 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-duo-red"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
