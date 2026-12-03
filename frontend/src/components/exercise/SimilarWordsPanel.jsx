import React, { useEffect, useRef, useState } from "react";
import {
  Volume2,
  Mic,
  Square,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { getSimilarWords, assessPracticeWord } from "../../services/exerciseService";
import { LANG_META } from "../../utils/similarWords";
import { speakText, stopSpeech } from "../../utils/tts";
import { playClickSound, playErrorSound, playSuccessSound } from "../../utils/soundEffects";

export default function SimilarWordsPanel({ targetText, language = "en" }) {
  const baseLang = String(language || "en").split("-")[0].toLowerCase().trim() || "en";
  const langMeta = LANG_META[baseLang] || {
    name: baseLang.toUpperCase(),
    bcp47: `${baseLang}-${baseLang.toUpperCase()}`,
  };

  const [focusWord, setFocusWord] = useState("");
  const [availableFocusWords, setAvailableFocusWords] = useState([]);
  const [similarWords, setSimilarWords] = useState([]);
  const [loadingWords, setLoadingWords] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Active individual word practice state
  const [activeWordItem, setActiveWordItem] = useState(null);
  const [speakingKey, setSpeakingKey] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [practiceError, setPracticeError] = useState("");
  const [wordResult, setWordResult] = useState(null);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const secondsRef = useRef(0);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const transcriptRef = useRef("");

  const cleanupPracticeMedia = () => {
    clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupPracticeMedia();
    };
  }, []);

  const loadSimilarWords = async (selectedFocus = null) => {
    if (!targetText) return;
    setLoadingWords(true);
    setLoadError("");
    try {
      const data = await getSimilarWords(targetText, baseLang, selectedFocus, 6);
      setFocusWord(data.focus_word || "");
      setAvailableFocusWords(data.available_focus_words || []);
      setSimilarWords(data.similar_words || []);
    } catch (err) {
      setLoadError(
        err.response?.data?.message ||
          `Could not load similar ${langMeta.name} words right now.`
      );
    } finally {
      setLoadingWords(false);
    }
  };

  useEffect(() => {
    cleanupPracticeMedia();
    setIsRecording(false);
    setActiveWordItem(null);
    setWordResult(null);
    setRecordedBlob(null);
    setPracticeError("");
    loadSimilarWords(null);
  }, [targetText, baseLang]);

  const handleListenWord = (word, slow = false) => {
    playClickSound();
    const key = `${word}:${slow ? "slow" : "normal"}`;
    speakText(word, baseLang, slow, {
      onLoading: () => setSpeakingKey(key),
      onStart: () => setSpeakingKey(key),
      onEnd: () => setSpeakingKey(null),
    });
  };

  const resetActiveWordAttempt = () => {
    cleanupPracticeMedia();
    setIsRecording(false);
    setRecordedBlob(null);
    setRecordingSeconds(0);
    secondsRef.current = 0;
    transcriptRef.current = "";
    setWordResult(null);
    setPracticeError("");
  };

  const handleSelectWordToPractice = (item) => {
    playClickSound();
    resetActiveWordAttempt();
    setActiveWordItem(item);
  };

  const handleStartWordRecording = async () => {
    if (!activeWordItem) return;
    stopSpeech();
    setSpeakingKey(null);
    playClickSound();
    setPracticeError("");
    setWordResult(null);
    setRecordedBlob(null);
    secondsRef.current = 0;
    setRecordingSeconds(0);
    transcriptRef.current = "";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = langMeta.bcp47;
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (evt) => {
            let tr = "";
            for (let i = 0; i < evt.results.length; i++) {
              tr += evt.results[i][0].transcript + " ";
            }
            transcriptRef.current = tr.trim();
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        } catch {}
      }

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
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {}
        }
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        if (secondsRef.current < 1) {
          setPracticeError("Recording was too brief. Hold for at least 1 second while speaking.");
          setRecordedBlob(null);
          return;
        }
        setRecordedBlob(new Blob(chunksRef.current, { type: mimeType }));
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setRecordingSeconds(secondsRef.current);
        if (secondsRef.current >= 6 && recorder.state === "recording") {
          clearInterval(timerRef.current);
          recorder.requestData();
          recorder.stop();
          setIsRecording(false);
        }
      }, 1000);
    } catch {
      setPracticeError("Microphone permission denied. Please enable microphone access to practice.");
    }
  };

  const handleStopWordRecording = () => {
    playClickSound();
    clearInterval(timerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.requestData();
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleEvaluateWord = async () => {
    if (!activeWordItem || !recordedBlob) return;
    playClickSound();
    setEvaluating(true);
    setPracticeError("");
    try {
      const res = await assessPracticeWord(
        activeWordItem.word,
        baseLang,
        recordedBlob,
        transcriptRef.current
      );
      setWordResult(res);
      if (res.passed) {
        playSuccessSound();
      } else {
        playErrorSound();
      }
    } catch (err) {
      setPracticeError(
        err.response?.data?.message ||
          err.message ||
          `Could not evaluate ${langMeta.name} word.`
      );
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <section className="bg-amber-50/50 border-2 border-amber-200 rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-duo-orange">
            <Sparkles className="w-4 h-4" />
            <span>
              {baseLang === "hi"
                ? "Hindi Phonetic Practice · Similar-Sounding Words (hi-IN)"
                : `Rhyming & Similar-Sounding Words · ${langMeta.name} (${langMeta.bcp47})`}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-600">
            {baseLang === "hi"
              ? "Practise Devanagari words that share similar consonants, vowels, or matras with "
              : `Practise ${langMeta.name} words that rhyme or share similar sounds with `}
            <span className="font-black text-duo-dark">"{focusWord}"</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadSimilarWords(focusWord)}
          disabled={loadingWords}
          className="text-xs font-black text-duo-blue hover:underline flex items-center gap-1"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingWords ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Focus Words extracted from Target Phrase */}
      {availableFocusWords.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-black uppercase text-duo-neutral mr-1">
            Focus Word:
          </span>
          {availableFocusWords.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                playClickSound();
                loadSimilarWords(w);
              }}
              className={`px-2.5 py-1 rounded-full text-xs font-black border transition ${
                focusWord === w
                  ? "bg-duo-orange text-white border-duo-orange"
                  : "bg-white text-duo-dark border-amber-200 hover:bg-amber-100"
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      )}

      {loadError && (
        <div className="text-xs font-bold text-duo-red-dark bg-red-50 border border-red-200 rounded-2xl p-2.5">
          {loadError}
        </div>
      )}

      {/* Generated Rhyming / Similar-Sounding Words Grid */}
      {loadingWords ? (
        <div className="text-xs font-bold text-duo-neutral py-4 text-center">
          Generating rhyming & phonetically similar {langMeta.name} words...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {similarWords.map((item) => {
            const isSelected = activeWordItem?.word === item.word;
            return (
              <div
                key={item.word}
                className={`bg-white border-2 rounded-2xl p-3 flex flex-col justify-between gap-2.5 transition ${
                  isSelected ? "border-duo-blue ring-2 ring-duo-blue/20" : "border-amber-200/80"
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-black text-duo-dark">{item.word}</span>
                    {item.transliteration && (
                      <span className="text-[11px] font-bold text-slate-400">
                        {item.transliteration}
                      </span>
                    )}
                  </div>
                  {item.meaning && baseLang !== "en" && (
                    <p className="text-[11px] font-bold text-slate-500">{item.meaning}</p>
                  )}
                  {item.meaning && baseLang === "en" && (
                    <p className="text-[11px] font-bold text-slate-500">{item.meaning}</p>
                  )}
                  {item.phonetic_reason && (
                    <p className="text-[11px] font-medium text-duo-blue mt-1">
                      {item.phonetic_reason}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 pt-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleListenWord(item.word, false)}
                    className={`min-w-0 py-1.5 px-1.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition truncate ${
                      speakingKey === `${item.word}:normal`
                        ? "bg-duo-blue text-white border-duo-blue"
                        : "bg-blue-50 text-duo-blue border-blue-200 hover:bg-blue-100"
                    }`}
                    title={`Listen (${langMeta.bcp47})`}
                  >
                    <Volume2 className="w-3 h-3 shrink-0" />
                    <span>Listen</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleListenWord(item.word, true)}
                    className={`py-1.5 px-2 rounded-xl border text-[11px] font-black shrink-0 transition ${
                      speakingKey === `${item.word}:slow`
                        ? "bg-amber-200 border-amber-400"
                        : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                    }`}
                    title="Listen slowly"
                  >
                    🐢
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectWordToPractice(item)}
                    className={`min-w-0 py-1.5 px-1.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition truncate ${
                      isSelected
                        ? "bg-duo-yellow text-slate-900 border-duo-yellow-dark"
                        : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
                    }`}
                  >
                    <Mic className="w-3 h-3 shrink-0" />
                    <span>Practice</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Embedded Word Speech Practice & Evaluation Box */}
      {activeWordItem && (
        <div className="bg-white border-2 border-duo-blue/40 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-duo-blue">
                Speaking Practice · {langMeta.name} ({langMeta.bcp47})
              </span>
              <h3 className="text-xl font-black text-duo-dark">
                "{activeWordItem.word}"{" "}
                {activeWordItem.transliteration && (
                  <span className="text-xs font-bold text-slate-400 ml-1">
                    ({activeWordItem.transliteration})
                  </span>
                )}
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleListenWord(activeWordItem.word, false)}
                className="btn-duo-blue py-1.5 px-3 rounded-xl text-xs flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Listen</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetActiveWordAttempt();
                  setActiveWordItem(null);
                }}
                className="text-xs font-bold text-slate-400 hover:text-duo-dark px-2"
              >
                Close
              </button>
            </div>
          </div>

          {practiceError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-2.5 text-xs font-bold text-duo-red-dark flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{practiceError}</span>
            </div>
          )}

          {!wordResult ? (
            <div className="flex flex-wrap items-center gap-3">
              {isRecording ? (
                <button
                  type="button"
                  onClick={handleStopWordRecording}
                  className="px-4 py-2 rounded-2xl bg-duo-red text-white text-xs font-black flex items-center gap-2 animate-pulse"
                >
                  <Square className="w-4 h-4 fill-white" />
                  <span>Stop ({recordingSeconds}s)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartWordRecording}
                  className="btn-duo-yellow text-slate-900 px-4 py-2 text-xs font-black flex items-center gap-2"
                >
                  <Mic className="w-4 h-4" />
                  <span>{recordedBlob ? "Record Again" : "Speak Word"}</span>
                </button>
              )}

              {recordedBlob && !isRecording && (
                <button
                  type="button"
                  onClick={handleEvaluateWord}
                  disabled={evaluating}
                  className="btn-duo-blue px-4 py-2 text-xs font-black"
                >
                  {evaluating ? "Evaluating..." : "Check Word"}
                </button>
              )}
            </div>
          ) : (
            <div
              className={`rounded-2xl p-3 border-2 space-y-2 ${
                wordResult.passed
                  ? "bg-emerald-50 border-emerald-200"
                  : "bg-red-50 border-red-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {wordResult.passed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-duo-red shrink-0" />
                  )}
                  <div>
                    <p
                      className={`text-xs font-black ${
                        wordResult.passed ? "text-emerald-900" : "text-duo-red-dark"
                      }`}
                    >
                      {wordResult.passed
                        ? `Correct! "${activeWordItem.word}" pronounced accurately (${Math.round(
                            wordResult.pronunciationScore
                          )}%)`
                        : `Incorrect pronunciation for "${activeWordItem.word}" (${Math.round(
                            wordResult.pronunciationScore
                          )}%)`}
                    </p>
                    {wordResult.transcript && (
                      <p className="text-[11px] font-bold text-slate-600">
                        Heard: "{wordResult.transcript}"
                      </p>
                    )}
                    <p className="text-xs font-medium text-slate-700 mt-0.5">
                      {wordResult.feedback}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={resetActiveWordAttempt}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-black text-duo-dark hover:bg-slate-50 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Word</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
