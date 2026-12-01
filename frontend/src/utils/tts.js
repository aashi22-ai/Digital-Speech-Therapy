/**
 * Cross-browser Text-To-Speech helper supporting Hindi (hi-IN), Spanish, French, German, and English.
 * Uses the backend `/api/tts` audio proxy first so browsers without local Hindi voices (or Referer restrictions)
 * play clear, native pronunciation reliably across desktop & mobile, with Web Speech API as secondary fallback.
 */

let activeAudio = null;

function getApiBase() {
  const rawBase = import.meta.env.VITE_API_URL || "/api";
  if (rawBase.endsWith("/api")) return rawBase;
  if (rawBase.startsWith("http")) return `${rawBase.replace(/\/+$/, "")}/api`;
  return rawBase;
}

function speakViaWebSpeech(text, language = "en", slow = false) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;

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
  window.speechSynthesis.speak(utterance);
}

export function speakText(text, language = "en", slow = false) {
  if (!text) return;

  // Stop any ongoing audio or browser speech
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

  const baseLang = (language || "en").split("-")[0].toLowerCase();
  const ttsUrl = `${getApiBase()}/tts?text=${encodeURIComponent(text)}&lang=${encodeURIComponent(
    baseLang
  )}&slow=${slow ? "true" : "false"}`;

  try {
    const audio = new Audio(ttsUrl);
    activeAudio = audio;

    let fellBack = false;
    const triggerFallback = () => {
      if (fellBack) return;
      fellBack = true;
      speakViaWebSpeech(text, baseLang, slow);
    };

    audio.onerror = triggerFallback;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        console.warn("Backend TTS audio play rejected, using Web Speech fallback:", err?.message);
        triggerFallback();
      });
    }
  } catch (err) {
    speakViaWebSpeech(text, baseLang, slow);
  }
}
