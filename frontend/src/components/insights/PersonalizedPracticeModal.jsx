import React, { useEffect, useRef, useState } from "react";
import { X, Volume2, Mic, Square, RefreshCw, RotateCcw, Sparkles, AlertTriangle, CheckCircle2 } from "lucide-react";
import { speakText, stopSpeech } from "../../utils/tts";
import { playClickSound, playErrorSound, playSuccessSound } from "../../utils/soundEffects";
import { submitPersonalizedPracticeAttempt } from "../../services/insightsService";
import PhonemeBreakdownPill from "./PhonemeBreakdownPill";

export default function PersonalizedPracticeModal({ exercise, onClose, onCompleted }) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [audioURL, setAudioURL] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const secondsRef = useRef(0);
  const streamRef = useRef(null);

  useEffect(() => {
    return () => {
      stopSpeech();
      clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  if (!exercise) return null;

  const isUnsupportedBrowser =
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function" ||
    typeof window.MediaRecorder === "undefined";

  const handleStartRecording = async () => {
    if (isUnsupportedBrowser) {
      setError("Audio recording is not supported in this browser. Please use Chrome, Edge, Firefox, or Safari.");
      return;
    }
    stopSpeech();
    playClickSound();
    setError("");
    setResult(null);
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
          setError("Recording was too brief. Please speak clearly for 1–8 seconds.");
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
        if (secondsRef.current >= 10 && recorder.state === "recording") {
          recorder.requestData();
          recorder.stop();
          setIsRecording(false);
        }
      }, 1000);
    } catch {
      setError("Microphone access was denied. Enable microphone permission in your browser settings.");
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

  const handleAssess = async () => {
    if (!recordedBlob) return;
    playClickSound();
    setSubmitting(true);
    setError("");
    try {
      const data = await submitPersonalizedPracticeAttempt(exercise._id, recordedBlob);
      setResult(data);
      const score = Math.round(data.assessment?.pronunciation_score || 0);
      if (data.assessment?.is_reliable && score >= 75) {
        playSuccessSound();
      } else {
        playErrorSound();
      }
      if (onCompleted) onCompleted(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not assess speech recording. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = () => {
    playClickSound();
    setResult(null);
    setRecordedBlob(null);
    setAudioURL(null);
    setError("");
  };

  const assessment = result?.assessment;
  const score = Math.round(assessment?.pronunciation_score || 0);
  const hasContrastPair = Boolean(exercise.contrastPair?.targetWord && exercise.contrastPair?.contrastWord);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl border-2 border-duo-gray max-w-xl w-full p-6 space-y-5 shadow-2xl my-auto">
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">
              Level {exercise.level} · {exercise.levelName}
            </span>
            <h2 className="text-xl font-black text-duo-dark mt-2">{exercise.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-duo-dark hover:bg-slate-100 transition"
            aria-label="Close practice modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Minimal Pair Side-by-Side Comparison (Level 2) */}
        {hasContrastPair && (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border-2 border-duo-yellow bg-yellow-50/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-amber-800">Target Sound</span>
                <button
                  type="button"
                  onClick={() => speakText(exercise.contrastPair.targetWord, exercise.language, false)}
                  className="p-1.5 rounded-lg bg-white border border-amber-200 text-amber-700 hover:bg-amber-100 transition"
                  title="Listen to target word"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xl font-black text-duo-dark capitalize">{exercise.contrastPair.targetWord}</p>
              <p className="font-mono text-xs text-amber-900">
                /{(exercise.contrastPair.targetPhonemes || []).join(" ")}/
              </p>
            </div>

            <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-slate-500">Contrast Word</span>
                <button
                  type="button"
                  onClick={() => speakText(exercise.contrastPair.contrastWord, exercise.language, false)}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
                  title="Listen to contrast word"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xl font-black text-slate-700 capitalize">{exercise.contrastPair.contrastWord}</p>
              <p className="font-mono text-xs text-slate-500">
                /{(exercise.contrastPair.contrastPhonemes || []).join(" ")}/
              </p>
            </div>
          </div>
        )}

        {/* Phrase Card + Audio Controls */}
        <div className="bg-slate-50 border-2 border-duo-gray rounded-2xl p-4 space-y-3">
          <p className="text-xs font-bold text-slate-500">{exercise.prompt}</p>
          <p className="text-2xl font-black text-duo-dark leading-snug">&ldquo;{exercise.targetText}&rdquo;</p>
          {exercise.phoneticGuide && (
            <p className="text-xs font-mono font-bold text-indigo-700">{exercise.phoneticGuide}</p>
          )}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => speakText(exercise.targetText, exercise.language, false)}
              className="btn-duo-blue py-1.5 px-3 rounded-xl text-xs"
            >
              <Volume2 className="w-4 h-4" />
              <span>Listen</span>
            </button>
            <button
              type="button"
              onClick={() => speakText(exercise.targetText, exercise.language, true)}
              className="btn-duo-gray py-1.5 px-3 rounded-xl text-xs"
            >
              <span>🐢 Slow</span>
            </button>
          </div>
        </div>

        {/* Simple Articulation Cue */}
        {exercise.articulationCues && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5 text-xs text-slate-700 space-y-1">
            <p className="font-black uppercase text-duo-blue tracking-wider text-[10px]">
              Articulation Tip (Tongue Placement &amp; Airflow)
            </p>
            <p className="font-semibold leading-relaxed">{exercise.articulationCues}</p>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-duo-red-dark text-xs font-bold px-4 py-2.5 rounded-2xl flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Recorder Controls */}
        {!result ? (
          <div className="flex flex-col items-center gap-3 pt-1">
            {isRecording ? (
              <button
                type="button"
                onClick={handleStopRecording}
                className="w-20 h-20 rounded-full bg-duo-red border-b-4 border-duo-red-dark text-white flex flex-col items-center justify-center shadow-lg animate-pulse"
              >
                <Square className="w-6 h-6 fill-white" />
                <span className="text-[10px] font-black mt-1">{recordingSeconds}s STOP</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={submitting}
                className="w-20 h-20 rounded-full bg-duo-blue border-b-4 border-duo-blue-dark text-white flex flex-col items-center justify-center shadow-lg hover:brightness-105"
              >
                <Mic className="w-7 h-7" />
                <span className="text-[10px] font-black mt-0.5">SPEAK</span>
              </button>
            )}

            {audioURL && !isRecording && (
              <div className="flex items-center gap-3">
                <audio controls src={audioURL} className="h-8 w-52" />
                <button
                  type="button"
                  onClick={handleAssess}
                  disabled={submitting}
                  className="btn-duo-yellow py-2.5 px-5 text-xs"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <span>CHECK SPEECH</span>
                  )}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border-2 p-4 space-y-3 bg-slate-50 border-duo-gray">
            {!assessment?.is_reliable ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-bold text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p>Assessment Uncertain (Confidence: {Math.round((assessment?.confidence || 0) * 100)}%)</p>
                  <p className="font-medium text-amber-800 mt-0.5">{assessment?.message}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-6 h-6 ${score >= 75 ? "text-emerald-600" : "text-amber-600"}`}
                  />
                  <div>
                    <p className="font-black text-base text-duo-dark">
                      {score >= 75 ? "Great articulation!" : "Keep building clarity!"} ({score}%)
                    </p>
                    <p className="text-xs font-semibold text-slate-500">
                      Heard: &ldquo;{assessment?.recognized_transcript || "—"}&rdquo; · Assessment Confidence:{" "}
                      {Math.round((assessment?.confidence || 0) * 100)}%
                    </p>
                  </div>
                </div>
              </div>
            )}

            {result.nextLevelUnlocked && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-xs font-black text-emerald-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span>Level {result.nextLevelUnlocked} exercises generated &amp; unlocked!</span>
              </div>
            )}

            <PhonemeBreakdownPill wordAssessments={assessment?.word_assessments} />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={handleRetry} className="btn-duo-gray py-2 px-4 text-xs">
                <RotateCcw className="w-4 h-4" />
                <span>RETRY</span>
              </button>
              <button type="button" onClick={onClose} className="btn-duo-yellow py-2 px-5 text-xs">
                DONE
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
