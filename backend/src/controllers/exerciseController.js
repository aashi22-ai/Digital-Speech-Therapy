const fs = require("fs");
const path = require("path");
const asyncHandler = require("express-async-handler");
const Exercise = require("../models/Exercise");
const User = require("../models/User");
const Attempt = require("../models/Attempt");
const Progress = require("../models/Progress");
const { referenceUploadDir } = require("../middleware/referenceUpload");
const {
  lookupWordGuideAI,
  getSimilarWordsAI,
  transcribeAudio,
  analyzeSpeech,
} = require("../services/aiServiceClient");
const { LANG_META } = require("../utils/similarWordsFallback");
const { validateExactPhrase } = require("../utils/phraseValidator");

const VALID_DIFFICULTIES = new Set(["beginner", "intermediate", "advanced"]);
const VALID_TYPES = new Set(["word", "sentence", "paragraph", "dialogue"]);
const VALID_STATUSES = new Set(["draft", "published"]);

const escapeRegex = (val = "") => val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeCategory = (cat) =>
  String(cat || "general")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-") || "general";

const sanitizeReferenceAudioUrl = (raw) => {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (val.startsWith("/api/exercises/reference-audio/")) return val;
  if (/^https?:\/\//i.test(val)) return val;
  throw new Error("Reference audio URL must be an uploaded audio file or start with http(s)://");
};

const removeLocalReferenceAudio = (audioPath) => {
  if (!audioPath || !audioPath.startsWith("/api/exercises/reference-audio/")) return;
  const filename = path.basename(audioPath);
  const fullPath = path.join(referenceUploadDir, filename);
  if (fullPath.startsWith(referenceUploadDir) && fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
};

// GET /api/exercises?type=&difficulty=&category=&language=&search=
const getExercises = asyncHandler(async (req, res) => {
  const filter = { status: { $ne: "draft" } };
  if (req.query.type) filter.type = String(req.query.type).trim();
  if (req.query.difficulty) filter.difficulty = String(req.query.difficulty).trim();
  if (req.query.category) filter.category = String(req.query.category).trim().toLowerCase();
  if (req.query.language) filter.language = String(req.query.language).trim().toLowerCase();

  if (req.query.search && String(req.query.search).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
    filter.$or = [{ title: rx }, { targetText: rx }, { category: rx }, { description: rx }];
  }

  const exercises = await Exercise.find(filter).sort({ createdAt: 1 });
  res.json(exercises);
});

// GET /api/exercises/categories
const getCategories = asyncHandler(async (req, res) => {
  const categories = await Exercise.distinct("category", { status: { $ne: "draft" } });
  res.json(categories.filter(Boolean).sort());
});

// GET /api/exercises/languages
const getLanguages = asyncHandler(async (req, res) => {
  const languages = await Exercise.distinct("language", { status: { $ne: "draft" } });
  res.json(languages.filter(Boolean).sort());
});

// GET /api/exercises/reference-audio/:filename (serves public admin curriculum reference audio only)
const getReferenceAudio = asyncHandler(async (req, res) => {
  const safeName = path.basename(req.params.filename || "");
  if (!safeName || safeName === "." || safeName === "..") {
    res.status(400);
    throw new Error("Invalid audio filename");
  }

  const fullPath = path.join(referenceUploadDir, safeName);
  if (!fullPath.startsWith(referenceUploadDir) || !fs.existsSync(fullPath)) {
    res.status(404);
    throw new Error("Reference audio not found");
  }

  res.sendFile(fullPath);
});

// GET /api/exercises/:id
const getExerciseById = asyncHandler(async (req, res) => {
  const exercise = await Exercise.findById(req.params.id);
  if (!exercise) {
    res.status(404);
    throw new Error("Exercise not found");
  }

  if (exercise.status === "draft" && !req.user?.isAdmin) {
    res.status(404);
    throw new Error("Exercise not found");
  }

  res.json(exercise);
});

// GET /api/exercises/admin/overview (admin only)
const getAdminOverview = asyncHandler(async (req, res) => {
  const [totalExercises, publishedExercises, draftExercises, totalUsers, totalAttempts, mostPracticed] =
    await Promise.all([
      Exercise.countDocuments(),
      Exercise.countDocuments({ status: { $ne: "draft" } }),
      Exercise.countDocuments({ status: "draft" }),
      User.countDocuments(),
      Attempt.countDocuments(),
      Attempt.aggregate([
        { $group: { _id: "$exerciseId", attemptCount: { $sum: 1 } } },
        { $sort: { attemptCount: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "exercises",
            localField: "_id",
            foreignField: "_id",
            as: "exercise",
          },
        },
        { $unwind: "$exercise" },
        {
          $project: {
            _id: 0,
            exerciseId: "$_id",
            title: "$exercise.title",
            category: "$exercise.category",
            difficulty: "$exercise.difficulty",
            language: "$exercise.language",
            status: { $ifNull: ["$exercise.status", "published"] },
            attemptCount: 1,
          },
        },
      ]),
    ]);

  res.json({
    totalExercises,
    publishedExercises,
    draftExercises,
    totalUsers,
    totalAttempts,
    mostPracticed,
  });
});

// GET /api/exercises/admin/all (admin only)
const getAdminExercises = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.difficulty) filter.difficulty = String(req.query.difficulty).trim();
  if (req.query.category) filter.category = String(req.query.category).trim().toLowerCase();
  if (req.query.language) filter.language = String(req.query.language).trim().toLowerCase();

  if (req.query.status === "draft") {
    filter.status = "draft";
  } else if (req.query.status === "published") {
    filter.status = { $ne: "draft" };
  }

  if (req.query.search && String(req.query.search).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
    filter.$or = [{ title: rx }, { targetText: rx }, { description: rx }, { category: rx }];
  }

  const [exercises, attemptCounts] = await Promise.all([
    Exercise.find(filter).sort({ createdAt: -1 }).lean(),
    Attempt.aggregate([{ $group: { _id: "$exerciseId", count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(attemptCounts.map((item) => [String(item._id), item.count]));

  const normalized = exercises.map((ex) => ({
    ...ex,
    status: ex.status || "published",
    attemptCount: countMap.get(String(ex._id)) || 0,
  }));

  res.json(normalized);
});

// GET /api/exercises/admin/lookup-ipa?text=...&language=en (admin only, verified dictionary lookup)
const lookupIpaSuggestion = asyncHandler(async (req, res) => {
  const rawText = String(req.query.text || "").trim();
  const language = String(req.query.language || "en").trim().toLowerCase();

  if (!rawText) {
    res.status(400);
    throw new Error("Provide a target phrase to look up IPA.");
  }

  const tokens = rawText
    .replace(/[^\p{L}\p{N}'\s-]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (tokens.length === 0) {
    return res.json({ available: false, ipa: "", message: "No lookup tokens found." });
  }

  try {
    const results = await Promise.all(
      tokens.map((tok) => lookupWordGuideAI(tok, language).catch(() => null))
    );

    const verifiedParts = [];
    let missingCount = 0;

    for (const item of results) {
      if (item && item.ipa && item.ipa_verified !== false && !String(item.ipa_source || "").includes("unavailable")) {
        verifiedParts.push(String(item.ipa).replace(/^\/|\/$/g, "").trim());
      } else {
        missingCount += 1;
      }
    }

    if (verifiedParts.length === 0 || missingCount > 0) {
      return res.json({
        available: false,
        ipa: "",
        message:
          missingCount > 0 && verifiedParts.length > 0
            ? "Partial dictionary coverage only — IPA left optional so nothing is fabricated."
            : "Verified dictionary IPA is unavailable for this phrase/language.",
      });
    }

    return res.json({
      available: true,
      ipa: `/${verifiedParts.join(" ")}/`,
      source: results[0]?.ipa_source || "CMUdict verified",
    });
  } catch (err) {
    return res.json({
      available: false,
      ipa: "",
      message: "Pronunciation dictionary service is currently unavailable.",
    });
  }
});

// POST /api/exercises (admin only)
const createExercise = asyncHandler(async (req, res) => {
  const {
    title,
    type,
    category,
    language,
    targetText,
    description,
    ipaTranscription,
    phonetic,
    translation,
    dialoguePrompt,
    difficulty,
    status,
    referenceAudio,
  } = req.body;

  if (!title || !String(title).trim()) {
    res.status(400);
    throw new Error("Exercise title is required");
  }

  if (!targetText || !String(targetText).trim()) {
    res.status(400);
    throw new Error("Target speech phrase is required");
  }

  const normalizedDifficulty = String(difficulty || "beginner").trim().toLowerCase();
  if (!VALID_DIFFICULTIES.has(normalizedDifficulty)) {
    res.status(400);
    throw new Error("Invalid difficulty level. Choose beginner, intermediate, or advanced.");
  }

  const normalizedType = String(type || "sentence").trim().toLowerCase();
  if (!VALID_TYPES.has(normalizedType)) {
    res.status(400);
    throw new Error("Invalid exercise type.");
  }

  const normalizedStatus = String(status || "published").trim().toLowerCase();
  if (!VALID_STATUSES.has(normalizedStatus)) {
    res.status(400);
    throw new Error("Invalid exercise status. Choose draft or published.");
  }

  let resolvedAudio = "";
  if (req.file) {
    resolvedAudio = `/api/exercises/reference-audio/${req.file.filename}`;
  } else if (referenceAudio) {
    try {
      resolvedAudio = sanitizeReferenceAudioUrl(referenceAudio);
    } catch (err) {
      res.status(400);
      throw err;
    }
  }

  const cleanIpa = String(ipaTranscription || "").trim();
  const cleanPhonetic = String(phonetic || "").trim() || cleanIpa;

  const exercise = await Exercise.create({
    title: String(title).trim(),
    type: normalizedType,
    category: normalizeCategory(category),
    language: String(language || "en").trim().toLowerCase() || "en",
    targetText: String(targetText).trim(),
    description: String(description || "").trim(),
    ipaTranscription: cleanIpa,
    phonetic: cleanPhonetic,
    translation: String(translation || "").trim(),
    dialoguePrompt: String(dialoguePrompt || "").trim(),
    referenceAudio: resolvedAudio,
    difficulty: normalizedDifficulty,
    status: normalizedStatus,
    createdBy: req.user._id,
  });

  res.status(201).json(exercise);
});

// PUT /api/exercises/:id (admin only)
const updateExercise = asyncHandler(async (req, res) => {
  const exercise = await Exercise.findById(req.params.id);
  if (!exercise) {
    res.status(404);
    throw new Error("Exercise not found");
  }

  const {
    title,
    type,
    category,
    language,
    targetText,
    description,
    ipaTranscription,
    phonetic,
    translation,
    dialoguePrompt,
    difficulty,
    status,
    referenceAudio,
    clearReferenceAudio,
  } = req.body;

  if (title !== undefined) {
    if (!String(title).trim()) {
      res.status(400);
      throw new Error("Exercise title cannot be empty");
    }
    exercise.title = String(title).trim();
  }

  if (targetText !== undefined) {
    if (!String(targetText).trim()) {
      res.status(400);
      throw new Error("Target speech phrase cannot be empty");
    }
    exercise.targetText = String(targetText).trim();
  }

  if (difficulty !== undefined) {
    const normalizedDifficulty = String(difficulty).trim().toLowerCase();
    if (!VALID_DIFFICULTIES.has(normalizedDifficulty)) {
      res.status(400);
      throw new Error("Invalid difficulty level");
    }
    exercise.difficulty = normalizedDifficulty;
  }

  if (type !== undefined) {
    const normalizedType = String(type).trim().toLowerCase();
    if (!VALID_TYPES.has(normalizedType)) {
      res.status(400);
      throw new Error("Invalid exercise type");
    }
    exercise.type = normalizedType;
  }

  if (status !== undefined) {
    const normalizedStatus = String(status).trim().toLowerCase();
    if (!VALID_STATUSES.has(normalizedStatus)) {
      res.status(400);
      throw new Error("Invalid exercise status");
    }
    exercise.status = normalizedStatus;
  }

  if (category !== undefined) exercise.category = normalizeCategory(category);
  if (language !== undefined) {
    exercise.language = String(language).trim().toLowerCase() || "en";
  }
  if (description !== undefined) exercise.description = String(description).trim();
  if (ipaTranscription !== undefined) {
    exercise.ipaTranscription = String(ipaTranscription).trim();
    if (phonetic === undefined) {
      exercise.phonetic = exercise.ipaTranscription || exercise.phonetic;
    }
  }
  if (phonetic !== undefined) exercise.phonetic = String(phonetic).trim();
  if (translation !== undefined) exercise.translation = String(translation).trim();
  if (dialoguePrompt !== undefined) exercise.dialoguePrompt = String(dialoguePrompt).trim();

  if (req.file) {
    removeLocalReferenceAudio(exercise.referenceAudio);
    exercise.referenceAudio = `/api/exercises/reference-audio/${req.file.filename}`;
  } else if (clearReferenceAudio === "true" || clearReferenceAudio === true) {
    removeLocalReferenceAudio(exercise.referenceAudio);
    exercise.referenceAudio = "";
  } else if (referenceAudio !== undefined) {
    try {
      const sanitized = sanitizeReferenceAudioUrl(referenceAudio);
      if (sanitized !== exercise.referenceAudio) {
        removeLocalReferenceAudio(exercise.referenceAudio);
      }
      exercise.referenceAudio = sanitized;
    } catch (err) {
      res.status(400);
      throw err;
    }
  }

  await exercise.save();
  res.json(exercise);
});

// PATCH /api/exercises/:id/publish (admin only)
const togglePublishExercise = asyncHandler(async (req, res) => {
  const exercise = await Exercise.findById(req.params.id);
  if (!exercise) {
    res.status(404);
    throw new Error("Exercise not found");
  }

  const requestedStatus = req.body?.status
    ? String(req.body.status).trim().toLowerCase()
    : null;

  if (requestedStatus && !VALID_STATUSES.has(requestedStatus)) {
    res.status(400);
    throw new Error("Invalid status. Use draft or published.");
  }

  const currentStatus = exercise.status || "published";
  exercise.status = requestedStatus || (currentStatus === "published" ? "draft" : "published");

  await exercise.save();
  res.json(exercise);
});

// DELETE /api/exercises/:id (admin only)
const deleteExercise = asyncHandler(async (req, res) => {
  const exercise = await Exercise.findById(req.params.id);
  if (!exercise) {
    res.status(404);
    throw new Error("Exercise not found");
  }

  // Keep user Attempts and Scores intact as historical data (getAttemptsByUser handles
  // missing populated exerciseId safely), while tidying Progress.completedExercises refs.
  await Progress.updateMany(
    { completedExercises: exercise._id },
    { $pull: { completedExercises: exercise._id } }
  );

  removeLocalReferenceAudio(exercise.referenceAudio);
  await exercise.deleteOne();
  res.json({ message: "Exercise deleted", id: req.params.id });
});

const resolveSimilarWords = async (req, res, forcedLanguage = null) => {
  const targetText = String(req.body?.targetText || req.query?.targetText || "").trim();
  const focusWord = req.body?.focusWord || req.query?.focusWord || null;
  const language = String(forcedLanguage || req.body?.language || req.query?.language || "en")
    .split("-")[0]
    .toLowerCase()
    .trim();
  const count = Math.min(10, Math.max(3, Number(req.body?.count || req.query?.count) || 6));

  if (!targetText && !focusWord) {
    res.status(400);
    throw new Error("targetText or focusWord is required for similar-word generation.");
  }

  const data = await getSimilarWordsAI(
    targetText || String(focusWord),
    language,
    focusWord,
    count
  );
  res.json(data);
};

// GET/POST /api/exercises/similar-words
const getSimilarWords = asyncHandler(async (req, res) => resolveSimilarWords(req, res, null));

// POST /api/exercises/hindi-similar-words (backward-compatible alias)
const getHindiSimilarWords = asyncHandler(async (req, res) =>
  resolveSimilarWords(req, res, "hi")
);

const evaluateSinglePracticeWord = async (req, res, forcedLanguage = null) => {
  const targetWord = String(req.body?.targetWord || "").trim();
  const language = String(forcedLanguage || req.body?.language || "en")
    .split("-")[0]
    .toLowerCase()
    .trim();
  if (!targetWord) {
    res.status(400);
    throw new Error("targetWord is required");
  }

  let transcript = "";
  if (req.file?.path) {
    try {
      transcript = await transcribeAudio(req.file.path, language);
    } catch {
      transcript = String(req.body?.clientTranscript || "").trim();
    }
    fs.unlink(req.file.path, () => {});
  }

  if (!transcript && req.body?.clientTranscript) {
    transcript = String(req.body.clientTranscript).trim();
  }

  const validation = validateExactPhrase(targetWord, transcript, language);
  const analysis = await analyzeSpeech(transcript, targetWord, language);
  const matched = Boolean(validation.phraseMatched);
  const pScore = matched ? Number(analysis.pronunciation_score ?? 90) : 0;
  const fScore = matched ? Number(analysis.fluency_score ?? 88) : 0;
  const langMeta = LANG_META[language] || { name: language.toUpperCase(), bcp47: `${language}-${language.toUpperCase()}` };

  res.json({
    targetWord,
    language,
    transcript,
    phraseMatched: matched,
    validationStatus: validation.validationStatus,
    pronunciationScore: pScore,
    fluencyScore: fScore,
    passed: matched && pScore >= 70,
    feedback: matched
      ? analysis.feedback
      : validation.validationStatus === "empty_or_unreliable"
      ? `No clear ${langMeta.name} word detected. Tap Listen (${langMeta.bcp47}) and try speaking the exact word again.`
      : `Incorrect pronunciation for "${targetWord}". Listen carefully and try speaking "${targetWord}" again.`,
    wordDiff: validation.wordDiff,
    extraWords: validation.extraWords,
  });
};

// POST /api/exercises/assess-word (multipart audio + targetWord + language + clientTranscript)
const assessPracticeWord = asyncHandler(async (req, res) =>
  evaluateSinglePracticeWord(req, res, null)
);

// POST /api/exercises/assess-hindi-word (backward-compatible alias)
const assessHindiSimilarWord = asyncHandler(async (req, res) =>
  evaluateSinglePracticeWord(req, res, "hi")
);

module.exports = {
  getExercises,
  getExerciseById,
  getCategories,
  getLanguages,
  getReferenceAudio,
  getAdminOverview,
  getAdminExercises,
  lookupIpaSuggestion,
  getSimilarWords,
  assessPracticeWord,
  getHindiSimilarWords,
  assessHindiSimilarWord,
  createExercise,
  updateExercise,
  togglePublishExercise,
  deleteExercise,
};
