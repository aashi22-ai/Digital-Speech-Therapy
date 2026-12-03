const axios = require("axios");
const fs = require("fs");
const FormData = require("form-data");

let rawAiUrl =
  process.env.AI_SERVICE_URL ||
  (process.env.RENDER ? "https://digital-speech-therapy-ai.onrender.com" : "http://localhost:8000");
if (rawAiUrl && !rawAiUrl.startsWith("http://") && !rawAiUrl.startsWith("https://")) {
  rawAiUrl = `https://${rawAiUrl}`;
}
const AI_SERVICE_URL = rawAiUrl.replace(/\/+$/, "");

const warmupAiService = () => {
  axios.get(`${AI_SERVICE_URL}/ai/health`, { timeout: 25000 }).catch(() => {});
};

const transcribeAudio = async (audioFilePath, language) => {
  const attemptTranscribe = async () => {
    const form = new FormData();
    form.append("file", fs.createReadStream(audioFilePath));
    if (language) form.append("language", language);

    const response = await axios.post(`${AI_SERVICE_URL}/ai/transcribe`, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      timeout: 55000,
    });
    return response.data.transcript || "";
  };

  try {
    return await attemptTranscribe();
  } catch (err) {
    const status = err.response?.status;
    if (!status || status >= 500) {
      console.warn("First AI transcription attempt failed (%s), retrying once...", err.message);
      try {
        return await attemptTranscribe();
      } catch (retryErr) {
        console.error("Transcription retry error from AI service:", retryErr.message);
      }
    } else {
      console.error("Transcription error from AI service:", err.message);
    }
    throw new Error("Could not transcribe speech. Please ensure the AI service is running.");
  }
};

const analyzeSpeech = async (transcript, targetText, language) => {
  try {
    const response = await axios.post(
      `${AI_SERVICE_URL}/ai/analyze`,
      {
        transcript: transcript || "",
        target_text: targetText,
        language: language || "en",
      },
      { timeout: 30000 }
    );

    return response.data;
  } catch (err) {
    console.warn("AI service analyze call failed, using deterministic scoring fallback:", err.message);

    // Unicode-aware word comparison supporting Hindi (Devanagari \p{L}\p{M}), Spanish, French, German
    const cleanWords = (txt) =>
      (txt || "")
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, "")
        .split(/\s+/)
        .filter(Boolean);

    const targetWords = cleanWords(targetText);
    const saidWords = cleanWords(transcript);

    let matchCount = 0;
    const wordDiff = targetWords.map((tw) => {
      const isMatch = saidWords.includes(tw);
      if (isMatch) matchCount++;
      return { word: tw, status: isMatch ? "correct" : "missing" };
    });

    if (saidWords.length === 0 || matchCount === 0) {
      return {
        pronunciation_score: 0,
        fluency_score: 0,
        feedback:
          "No speech detected. Please check that your microphone is unmuted, tap Retry, and speak clearly.",
        word_diff: wordDiff,
        extra_words: [],
      };
    }

    const pScore = Math.min(100, Math.round((matchCount / Math.max(1, targetWords.length)) * 100));
    const fScore = Math.max(10, Math.min(100, Math.round(pScore * 0.95)));

    return {
      pronunciation_score: pScore,
      fluency_score: fScore,
      feedback:
        pScore >= 80
          ? "Clear articulation and strong rhythm! Your pronunciation was easy to follow."
          : "Keep practicing! Slow down slightly and articulate each sound with relaxed breath.",
      word_diff: wordDiff,
      extra_words: [],
    };
  }
};

const assessPhonemes = async (audioFilePath, targetText, language = "en", observedTranscript = null) => {
  const attemptAssess = async () => {
    const form = new FormData();
    form.append("target_text", targetText);
    form.append("language", language || "en");
    if (audioFilePath && fs.existsSync(audioFilePath)) {
      form.append("file", fs.createReadStream(audioFilePath));
    } else if (observedTranscript) {
      form.append("observed_transcript", observedTranscript);
    }

    const response = await axios.post(`${AI_SERVICE_URL}/ai/assess-phonemes`, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      timeout: 55000,
    });
    return response.data;
  };

  try {
    return await attemptAssess();
  } catch (err) {
    const status = err.response?.status;
    if (!status || status >= 500) {
      try {
        return await attemptAssess();
      } catch (retryErr) {
        console.warn("Phoneme assessment AI retry failed:", retryErr.message);
      }
    }
    return {
      supported: true,
      assessment_status: "uncertain",
      language: language || "en",
      target_text: targetText,
      recognized_transcript: "",
      confidence: 0,
      acoustic_quality: 0,
      is_reliable: false,
      noise_detected: false,
      speech_detected: false,
      pronunciation_score: 0,
      word_assessments: [],
      substitutions: [],
      omissions: [],
      insertions: [],
      message: "Phoneme assessment service is temporarily unavailable; your recording was saved safely.",
    };
  }
};

const generatePersonalizedExercisesAI = async (payload) => {
  const response = await axios.post(`${AI_SERVICE_URL}/ai/generate-exercises`, payload, {
    timeout: 35000,
  });
  return response.data;
};

const lookupWordGuideAI = async (word, language = "en") => {
  const response = await axios.get(`${AI_SERVICE_URL}/ai/guide/lookup`, {
    params: { word, language },
    timeout: 20000,
  });
  return response.data;
};

const getPhonemeWordRecommendationsAI = async (payload) => {
  const response = await axios.post(`${AI_SERVICE_URL}/ai/guide/recommendations`, payload, {
    timeout: 25000,
  });
  return response.data;
};

module.exports = {
  transcribeAudio,
  analyzeSpeech,
  warmupAiService,
  assessPhonemes,
  generatePersonalizedExercisesAI,
  lookupWordGuideAI,
  getPhonemeWordRecommendationsAI,
};
