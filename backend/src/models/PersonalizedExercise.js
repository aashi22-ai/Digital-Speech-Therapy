const mongoose = require("mongoose");

const personalizedExerciseSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    profileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SpeechDifficultyProfile",
      required: true,
    },
    targetPhoneme: { type: String, required: true },
    observedPhoneme: { type: String, default: null },
    soundLabel: { type: String, required: true },
    language: { type: String, default: "en" },
    level: { type: Number, min: 1, max: 5, required: true },
    levelName: { type: String, required: true },
    exerciseType: {
      type: String,
      enum: ["awareness", "minimal-pair", "word", "sentence", "conversation"],
      required: true,
    },
    title: { type: String, required: true },
    prompt: { type: String, required: true },
    targetText: { type: String, required: true },
    phoneticGuide: { type: String, default: "" },
    articulationCues: { type: String, default: "" },
    focusWords: { type: [String], default: [] },
    contrastPair: {
      targetWord: { type: String, default: "" },
      contrastWord: { type: String, default: "" },
      targetPhonemes: { type: [String], default: [] },
      contrastPhonemes: { type: [String], default: [] },
    },
    status: {
      type: String,
      enum: ["recommended", "in_progress", "completed"],
      default: "recommended",
    },
    attemptsCount: { type: Number, default: 0 },
    bestScore: { type: Number, default: 0 },
    latestScore: { type: Number, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

personalizedExerciseSchema.index({ userId: 1, targetPhoneme: 1, level: 1 });

module.exports = mongoose.model("PersonalizedExercise", personalizedExerciseSchema);
