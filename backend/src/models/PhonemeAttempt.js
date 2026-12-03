const mongoose = require("mongoose");

const phonemeEventSchema = new mongoose.Schema(
  {
    position: { type: Number, required: true },
    expected: { type: String, default: null },
    observed: { type: String, default: null },
    type: {
      type: String,
      enum: ["match", "substitution", "omission", "insertion"],
      required: true,
    },
  },
  { _id: false }
);

const wordAssessmentSchema = new mongoose.Schema(
  {
    intendedWord: { type: String, required: true },
    recognizedWord: { type: String, default: "" },
    status: { type: String, default: "correct" },
    expectedPhonemes: { type: [String], default: [] },
    observedPhonemes: { type: [String], default: [] },
    phonemeEvents: { type: [phonemeEventSchema], default: [] },
    wordAccuracy: { type: Number, default: 100 },
    confidence: { type: Number, default: 0 },
  },
  { _id: false }
);

const phonemeAttemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    attemptId: { type: mongoose.Schema.Types.ObjectId, ref: "Attempt", default: null },
    exerciseId: { type: mongoose.Schema.Types.ObjectId, ref: "Exercise", default: null },
    personalizedExerciseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PersonalizedExercise",
      default: null,
    },
    language: { type: String, default: "en" },
    targetText: { type: String, required: true },
    recognizedTranscript: { type: String, default: "" },
    pronunciationScore: { type: Number, min: 0, max: 100, default: 0 },
    assessmentConfidence: { type: Number, min: 0, max: 1, default: 0 },
    acousticQuality: { type: Number, min: 0, max: 1, default: 0 },
    isReliable: { type: Boolean, default: true },
    noiseDetected: { type: Boolean, default: false },
    speechDetected: { type: Boolean, default: true },
    assessmentStatus: { type: String, default: "assessed" },
    wordAssessments: { type: [wordAssessmentSchema], default: [] },
  },
  { timestamps: true }
);

phonemeAttemptSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("PhonemeAttempt", phonemeAttemptSchema);
