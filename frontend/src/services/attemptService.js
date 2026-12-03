import api from "./api";
import { getExerciseById } from "./exerciseService";
import { isGuestExerciseAllowed, recordGuestExerciseUsage } from "../utils/guestAccess";
import { validateExactPhrase } from "../utils/phraseValidation";

export const submitAttempt = async (audioBlob, exerciseId, clientTranscript = "") => {
  const token = localStorage.getItem("token");
  const isDemo = token === "demo-session-token";

  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.webm");
  formData.append("exerciseId", exerciseId);
  if (clientTranscript && clientTranscript.trim()) {
    formData.append("clientTranscript", clientTranscript.trim());
  }

  // If not demo mode, send to real backend
  if (!isDemo) {
    try {
      const res = await api.post("/attempts", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return res.data;
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Could not analyze speech. Ensure backend & AI service are running.";
      throw new Error(msg);
    }
  }

  // Demo Mode: enforce 2-exercise guest cap and provide evaluation matching the exercise
  if (!isGuestExerciseAllowed(exerciseId)) {
    throw new Error(
      "Guest preview limit reached: guest users can only use up to 2 exercises. Create a free account to continue."
    );
  }
  recordGuestExerciseUsage(exerciseId);

  const exercise = await getExerciseById(exerciseId);
  const targetText = exercise?.targetText || "";
  const recognizedText = (clientTranscript || "").trim();
  const validation = validateExactPhrase(targetText, recognizedText, exercise?.language || "en");

  const phraseMatched = Boolean(validation.phraseMatched);
  const pScore = phraseMatched
    ? 94
    : validation.matchedCount === 0 ||
      ["empty_or_unreliable", "wrong_language", "wrong_language_or_phrase"].includes(
        validation.validationStatus
      )
    ? 0
    : Math.min(45, Math.round(validation.strictWordAccuracy * 0.45));
  const fScore = phraseMatched ? 92 : Math.min(pScore, Math.round(pScore * 0.9));

  return {
    attempt: {
      _id: `demo-attempt-${Date.now()}`,
      transcript: recognizedText,
      createdAt: new Date().toISOString(),
    },
    score: {
      pronunciationScore: pScore,
      fluencyScore: fScore,
      aiFeedback: phraseMatched
        ? `Clear articulation! You spoke "${targetText.slice(0, 40)}" accurately in the expected language.`
        : validation.validationMessage,
      wordDiff: validation.wordDiff,
      extraWords: validation.extraWords,
      phraseMatched,
      validationStatus: validation.validationStatus,
      validationMessage: validation.validationMessage,
    },
    gamification: {
      xpEarned: phraseMatched ? 15 : 0,
      totalXp: 140,
      streak: 1,
      hearts: 5,
      gems: 175,
    },
  };
};

export const getAttemptsByUser = (userId) =>
  api
    .get(`/attempts/user/${userId}`)
    .then((res) => res.data)
    .catch(() => [
      {
        _id: "demo-attempt-1",
        exerciseTitle: "Basic Greeting",
        difficulty: "beginner",
        transcript: "Hello, how are you doing today?",
        createdAt: new Date(Date.now() - 3600000).toISOString(),
        pronunciationScore: 92,
        fluencyScore: 88,
      },
      {
        _id: "demo-attempt-2",
        exerciseTitle: "Tongue Twister: S-Sound Seashells",
        difficulty: "intermediate",
        transcript: "She sells seashells by the seashore.",
        createdAt: new Date(Date.now() - 86400000).toISOString(),
        pronunciationScore: 85,
        fluencyScore: 82,
      },
    ]);
