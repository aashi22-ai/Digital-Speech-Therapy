/**
 * Robust cross-browser Text-To-Speech helper supporting Hindi (hi-IN), Spanish, French, German, English.
 * Falls back gracefully to Google Translate TTS audio if the OS lacks a native voice for a language (very common for Hindi on Windows/Linux).
 */
export function speakText(text, language = "en", slow = false) {
  if (!text) return;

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

  const playCloudFallback = () => {
    try {
      const encoded = encodeURIComponent(text.slice(0, 200));
      const ttsspeed = slow ? 0.3 : 0.9;
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encoded}&tl=${baseLang}&client=tw-ob&ttsspeed=${ttsspeed}`;
      const audio = new Audio(url);
      audio.playbackRate = slow ? 0.8 : 1.0;
      audio.play().catch((err) => {
        console.warn("TTS cloud audio fallback blocked or unavailable:", err);
      });
    } catch (e) {
      console.warn("TTS fallback error:", e);
    }
  };

  if (typeof window === "undefined" || !window.speechSynthesis) {
    playCloudFallback();
    return;
  }

  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();

  // Check if an explicit voice exists for the target language (especially critical for Hindi hi-IN)
  const matchingVoice =
    voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(baseLang.toLowerCase()));

  if (voices.length > 0 && !matchingVoice) {
    // OS has no voice installed for this language -> immediately use cloud TTS audio
    playCloudFallback();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = bcp47;
  if (matchingVoice) {
    utterance.voice = matchingVoice;
  }
  utterance.rate = slow ? 0.65 : 0.95;

  utterance.onerror = () => {
    playCloudFallback();
  };

  // Trigger cloud fallback if speechSynthesis stalls silently (common for missing Hindi packs)
  let started = false;
  utterance.onstart = () => {
    started = true;
  };
  setTimeout(() => {
    if (!started && window.speechSynthesis && !window.speechSynthesis.speaking) {
      playCloudFallback();
    }
  }, 600);

  window.speechSynthesis.speak(utterance);
}
