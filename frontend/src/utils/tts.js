/**
 * Cross-browser Text-To-Speech helper supporting Hindi (hi-IN), Spanish, French, German, and English.
 * Pre-fetches MP3 streams from `/api/tts` into in-memory Blob URLs for instant playback
 * and falls back reliably to the browser's Web Speech API when backend TTS fails or stalls.
 */

let activeAudio = null;
let activeUtterance = null;
let activeFallbackTimer = null;
let activeWebSpeechTimer = null;
const blobCache = new Map();
const failedKeys = new Set();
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
  const baseLang = (language || "en").split("-")[0].toLowerCase().trim();
  return `${getApiBase()}/tts?text=${encodeURIComponent(text)}&lang=${encodeURIComponent(
    baseLang
  )}&slow=${slow ? "true" : "false"}`;
}

export function prefetchSpeech(text, language = "en") {
  if (!text || typeof fetch === "undefined") return;
  const baseLang = (language || "en").split("-")[0].toLowerCase().trim();

  [false, true].forEach((slow) => {
    const key = `${baseLang}:${slow}:${text}`;
    if (blobCache.has(key) || inflightFetches.has(key)) return;

    const url = buildTtsUrl(text, baseLang, slow);
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (ct && !ct.includes("audio") && !ct.includes("octet-stream")) {
          throw new Error(`Invalid content-type: ${ct}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (blob && blob.size > 100) {
          failedKeys.delete(key);
          const objUrl = URL.createObjectURL(blob);
          blobCache.set(key, objUrl);
        } else {
          failedKeys.add(key);
        }
      })
      .catch(() => {
        failedKeys.add(key);
      })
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

  const baseLang = (language || "en").split("-")[0].toLowerCase().trim();
  const bcp47 = langCodeMap[baseLang] || "en-US";
  const synth = window.speechSynthesis;

  const enqueueSpeak = () => {
    try {
      if (synth.paused) synth.resume();
    } catch {}

    const voices = synth.getVoices ? synth.getVoices() : [];
    const matchingVoice =
      voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(baseLang.toLowerCase()));

    const utterance = new SpeechSynthesisUtterance(text);
    activeUtterance = utterance;
    utterance.lang = bcp47;
    if (matchingVoice) {
      utterance.voice = matchingVoice;
    }
    utterance.rate = slow ? 0.65 : 0.95;

    let finished = false;
    const finishWatchdog = setTimeout(() => {
      if (!finished) {
        finished = true;
        if (activeUtterance === utterance) activeUtterance = null;
        callbacks?.onEnd?.();
      }
    }, Math.max(4000, Math.min(18000, text.length * (slow ? 180 : 120))));

    const cleanup = () => {
      if (finished) return;
      finished = true;
      clearTimeout(finishWatchdog);
      if (activeUtterance === utterance) activeUtterance = null;
      callbacks?.onEnd?.();
    };

    utterance.onstart = () => {
      callbacks?.onStart?.();
    };
    utterance.onend = cleanup;
    utterance.onerror = cleanup;

    callbacks?.onStart?.();
    synth.speak(utterance);
  };

  // Chromium silently cancels an utterance queued synchronously right after cancel()
  if (synth.speaking || synth.pending) {
    try {
      synth.cancel();
    } catch {}
    activeWebSpeechTimer = setTimeout(enqueueSpeak, 50);
  } else {
    enqueueSpeak();
  }
}

export function stopSpeech() {
  if (activeFallbackTimer) {
    clearTimeout(activeFallbackTimer);
    activeFallbackTimer = null;
  }
  if (activeWebSpeechTimer) {
    clearTimeout(activeWebSpeechTimer);
    activeWebSpeechTimer = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onplaying = null;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  activeUtterance = null;
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {}
  }
}

export function speakText(text, language = "en", slow = false, callbacks = {}) {
  if (!text || !String(text).trim()) {
    callbacks?.onEnd?.();
    return;
  }
  stopSpeech();

  const cleanText = String(text).trim();
  const baseLang = (language || "en").split("-")[0].toLowerCase().trim();
  const key = `${baseLang}:${Boolean(slow)}:${cleanText}`;

  // If prefetch already proved backend TTS unavailable for this phrase, speak immediately via Web Speech
  if (!blobCache.has(key) && failedKeys.has(key)) {
    speakViaWebSpeech(cleanText, baseLang, slow, callbacks);
    return;
  }

  const audioSrc = blobCache.get(key) || buildTtsUrl(cleanText, baseLang, slow);

  try {
    const audio = new Audio(audioSrc);
    activeAudio = audio;
    callbacks?.onLoading?.();

    let started = false;
    let fellBack = false;

    const triggerFallback = () => {
      if (fellBack) return;
      fellBack = true;
      if (activeFallbackTimer) {
        clearTimeout(activeFallbackTimer);
        activeFallbackTimer = null;
      }
      if (activeAudio === audio) {
        try {
          audio.pause();
        } catch {}
        activeAudio = null;
      }
      speakViaWebSpeech(cleanText, baseLang, slow, callbacks);
    };

    // Guard against hanging /api/tts requests on cold starts or blocked networks
    activeFallbackTimer = setTimeout(() => {
      if (!started) {
        triggerFallback();
      }
    }, 3000);

    audio.onplaying = () => {
      started = true;
      if (activeFallbackTimer) {
        clearTimeout(activeFallbackTimer);
        activeFallbackTimer = null;
      }
      callbacks?.onStart?.();
    };
    audio.onended = () => {
      if (activeFallbackTimer) {
        clearTimeout(activeFallbackTimer);
        activeFallbackTimer = null;
      }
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
    speakViaWebSpeech(cleanText, baseLang, slow, callbacks);
  }
}
