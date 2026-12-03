import api from "./api";

export const getMySpeechInsights = () => {
  if (localStorage.getItem("token") === "demo-session-token") {
    return Promise.resolve({
      hasSufficientData: false,
      totalAssessments: 0,
      reliableAssessments: 0,
      uncertainAssessments: 0,
      averageConfidence: 0,
      frequentlyMispronouncedSounds: [],
      monitoringSounds: [],
      substitutionPatterns: [],
      wordsNeedingPractice: [],
      improvementOverTime: [],
      recentlyImprovedSounds: [],
      recommendedExercises: [],
    });
  }
  return api.get("/insights").then((res) => res.data);
};

export const generateExercisesForDifficulty = (targetPhoneme, levels = [1, 2, 3, 4, 5], language = "en") =>
  api
    .post("/insights/generate", { targetPhoneme, levels, language })
    .then((res) => res.data);

export const submitPersonalizedPracticeAttempt = (
  personalizedExerciseId,
  audioBlob,
  observedTranscript = ""
) => {
  const formData = new FormData();
  if (audioBlob) {
    formData.append("audio", audioBlob, "practice.webm");
  }
  if (observedTranscript && observedTranscript.trim()) {
    formData.append("observedTranscript", observedTranscript.trim());
  }

  return api
    .post(`/insights/practice/${personalizedExerciseId}/attempt`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    .then((res) => res.data);
};

export const assessCustomSpeech = (targetText, language = "en", audioBlob = null, observedTranscript = "") => {
  const formData = new FormData();
  formData.append("targetText", targetText);
  formData.append("language", language);
  if (audioBlob) {
    formData.append("audio", audioBlob, "assess.webm");
  }
  if (observedTranscript && observedTranscript.trim()) {
    formData.append("observedTranscript", observedTranscript.trim());
  }
  return api
    .post("/insights/assess", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    .then((res) => res.data);
};
