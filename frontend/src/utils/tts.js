/**
 * Cross-browser Text-To-Speech helper supporting Hindi (hi-IN), Spanish, French, German, and English.
 * Pre-fetches MP3 streams from `/api/tts` into in-memory Blob URLs for instant playback
 * and falls back cleanly to the browser's Web Speech API if offline or blocked.
 */

let activeAudio = null;
const blobCache = new Map();
const inflightFetches = new Map();

if (typeof window !== "undefined" && window.speechSynthesis) {
  try {
    window.speechSynthesis.getVoices();
  } catch {}
}

function getApiBase() {
  const rawBase = import.meta.env.VITE_API_URL || "/api";
  if (rawBase.endsWith("/api")) return rawBase;
  if (rawBase.startsWith("http")) return `${rawBase.replace(/\/+$/, "")}/api`;
  return rawBase;
}

function buildTtsUrl(text, language = "en", slow = false) {
  const baseLang = (language || "en").split("-")[0].toLowerCase();
  return `${getApiBase()}/tts?text=${encodeURIComponent(text)}&lang=${encodeURIComponent(
    baseLang
  )}&slow=${slow ? "true" : "false"}`;
}

export function prefetchSpeech(text, language = "en") {
  if (!text || typeof fetch === "undefined") return;
  const baseLang = (language || "en").split("-")[0].toLowerCase();

  [false, true].forEach((slow) => {
    const key = `${baseLang}:${slow}:${text}`;
    if (blobCache.has(key) || inflightFetches.has(key)) return;

    const url = buildTtsUrl(text, baseLang, slow);
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (blob && blob.size > 100) {
          const objUrl = URL.createObjectURL(blob);
          blobCache.set(key, objUrl);
        }
      })
      .catch(() => {})
      .finally(() => {
        inflightFetches.delete(key);
      });

    inflightFetches.set(key, p);
  });
}

function speakViaWebSpeech(text, language = "en", slow = false, callbacks = {}) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    callbacks?.onEnd?.();
    return;
  }

  const langCodeMap = {
    en: "en-US",
    es: "es-ES",
    fr: "fr-FR",
    de: "de-DE",
    hi: "hi-IN",
    it: "it-IT",
    ja: "ja-JP",
  };

  const bcp47 = langCodeMap[language] || "en-US";
  const baseLang = bcp47.split("-")[0];

  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();
  const matchingVoice =
    voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(baseLang.toLowerCase()));

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = bcp47;
  if (matchingVoice) {
    utterance.voice = matchingVoice;
  }
  utterance.rate = slow ? 0.65 : 0.95;

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => callbacks?.onEnd?.();

  window.speechSynthesis.speak(utterance);
}

export function stopSpeech() {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export function speakText(text, language = "en", slow = false, callbacks = {}) {
  if (!text) return;
  stopSpeech();

  const baseLang = (language || "en").split("-")[0].toLowerCase();
  const key = `${baseLang}:${Boolean(slow)}:${text}`;
  const audioSrc = blobCache.get(key) || buildTtsUrl(text, baseLang, slow);

  try {
    const audio = new Audio(audioSrc);
    activeAudio = audio;
    callbacks?.onLoading?.();

    let fellBack = false;
    const triggerFallback = () => {
      if (fellBack) return;
      fellBack = true;
      if (activeAudio === audio) activeAudio = null;
      speakViaWebSpeech(text, baseLang, slow, callbacks);
    };

    audio.onplaying = () => callbacks?.onStart?.();
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      callbacks?.onEnd?.();
    };
    audio.onerror = triggerFallback;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        console.warn("TTS audio play failed, using Web Speech fallback:", err?.message);
        triggerFallback();
      });
    }
  } catch {
    speakViaWebSpeech(text, baseLang, slow, callbacks);
  }
}
