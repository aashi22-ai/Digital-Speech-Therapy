const mongoose = require("mongoose");

const savedWordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    word: { type: String, required: true, trim: true, lowercase: true },
    language: { type: String, default: "en", trim: true },
    ipa: { type: String, default: "" },
    phonemes: { type: [String], default: [] },
    syllableCount: { type: Number, default: 1 },
    targetPhoneme: { type: String, default: "" },
    attemptsCount: { type: Number, default: 0 },
    bestScore: { type: Number, default: null },
  },
  { timestamps: true }
);

savedWordSchema.index({ userId: 1, word: 1, language: 1 }, { unique: true });

module.exports = mongoose.model("SavedWord", savedWordSchema);
