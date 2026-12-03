const mongoose = require("mongoose");

const substituteStatSchema = new mongoose.Schema(
  {
    observedPhoneme: { type: String, required: true },
    count: { type: Number, default: 1 },
    confidenceSum: { type: Number, default: 0 },
  },
  { _id: false }
);

const struggleWordSchema = new mongoose.Schema(
  {
    word: { type: String, required: true },
    recognizedWord: { type: String, default: "" },
    expectedPhonemes: { type: [String], default: [] },
    observedPhonemes: { type: [String], default: [] },
    attemptCount: { type: Number, default: 1 },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const accuracyPointSchema = new mongoose.Schema(
  {
    accuracy: { type: Number, required: true },
    confidence: { type: Number, required: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const speechDifficultyProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    language: { type: String, default: "en" },
    targetPhoneme: { type: String, required: true },
    soundLabel: { type: String, required: true },
    topSubstitute: { type: String, default: null },
    substituteStats: { type: [substituteStatSchema], default: [] },
    struggleWords: { type: [struggleWordSchema], default: [] },
    totalOccurrences: { type: Number, default: 0 },
    errorOccurrences: { type: Number, default: 0 },
    omissionCount: { type: Number, default: 0 },
    confidenceSum: { type: Number, default: 0 },
    averageConfidence: { type: Number, default: 0 },
    currentAccuracy: { type: Number, default: 100 },
    recentAccuracyHistory: { type: [accuracyPointSchema], default: [] },
    status: {
      type: String,
      enum: ["monitoring", "active_difficulty", "improving", "mastered"],
      default: "monitoring",
    },
    currentLevel: { type: Number, min: 1, max: 5, default: 1 },
    articulationTip: {
      tonguePlacement: { type: String, default: "" },
      airflow: { type: String, default: "" },
      practiceCue: { type: String, default: "" },
    },
    lastAssessedAt: { type: Date, default: Date.now },
    improvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

speechDifficultyProfileSchema.index(
  { userId: 1, language: 1, targetPhoneme: 1 },
  { unique: true }
);

module.exports = mongoose.model("SpeechDifficultyProfile", speechDifficultyProfileSchema);
