const mongoose = require("mongoose");

const exerciseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["word", "sentence", "paragraph", "dialogue"],
      default: "sentence",
    },
    category: { type: String, default: "general", trim: true },
    language: { type: String, default: "en", trim: true, lowercase: true }, // ISO code: en, es, fr, de, hi, ...
    targetText: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    ipaTranscription: { type: String, default: "", trim: true },
    translation: { type: String, default: "", trim: true },
    phonetic: { type: String, default: "", trim: true },
    dialoguePrompt: { type: String, default: "", trim: true }, // Mascot's question in conversation practice
    referenceAudio: { type: String, default: "", trim: true },
    difficulty: {
      type: String,
      enum: ["beginner", "intermediate", "advanced"],
      default: "beginner",
    },
    status: {
      type: String,
      enum: ["draft", "published"],
      default: "published",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Exercise", exerciseSchema);
