const asyncHandler = require("express-async-handler");
const SavedWord = require("../models/SavedWord");
const SpeechDifficultyProfile = require("../models/SpeechDifficultyProfile");
const Progress = require("../models/Progress");
const {
  assessPhonemes,
  getPhonemeWordRecommendationsAI,
  lookupWordGuideAI,
} = require("../services/aiServiceClient");
const { recordAndAnalyzePhonemeAttempt } = require("../services/patternDetectionService");

// GET /api/guide/lookup?word=pizza&language=en
const lookupWord = asyncHandler(async (req, res) => {
  const word = (req.query.word || "").toString().trim();
  const language = (req.query.language || "en").toString().trim().toLowerCase();

  if (!word) {
    res.status(400);
    throw new Error("Please provide a word to search.");
  }

  let guide;
  try {
    guide = await lookupWordGuideAI(word, language);
  } catch (err) {
    console.warn("Pronunciation dictionary lookup error:", err.message);
    res.status(503);
    throw new Error(
      "Pronunciation dictionary service is currently warming up. Please try again in a few seconds."
    );
  }

  const savedEntry = req.user
    ? await SavedWord.findOne({
        userId: req.user._id,
        word: (guide.word || word).toLowerCase(),
        language,
      }).lean()
    : null;

  res.json({
    ...guide,
    isSaved: Boolean(savedEntry),
    savedRecord: savedEntry || null,
  });
});

// GET /api/guide/recommendations?offset=0&limit=6&phoneme=...
const getPersonalizedWordRecommendations = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 6));
  const phonemeFilter = (req.query.phoneme || "").toString().trim();

  // Pull real assessment history from SpeechDifficultyProfile
  const query = { userId };
  if (phonemeFilter) {
    query.targetPhoneme = phonemeFilter;
  }

  const allProfiles = await SpeechDifficultyProfile.find(query)
    .sort({ status: 1, errorOccurrences: -1, lastAssessedAt: -1 })
    .lean();

  // Prioritize active difficulties first, then monitoring sounds if errors >= 1
  const difficultyProfiles = allProfiles.filter(
    (p) => p.status === "active_difficulty" || p.status === "improving" || p.errorOccurrences >= 1
  );

  const savedWords = await SavedWord.find({ userId }).lean();
  const savedSet = new Set(savedWords.map((s) => s.word.toLowerCase()));

  if (difficultyProfiles.length === 0) {
    return res.json({
      hasIdentifiedDifficulties: false,
      groups: [],
      message:
        "No recurring sound difficulties identified from your recordings yet. Search any word above or record a few phrases to unlock sound-targeted recommendations.",
    });
  }

  const phonemeTargets = difficultyProfiles.slice(0, 4).map((p) => ({
    target_phoneme: p.targetPhoneme,
    sound_label: p.soundLabel,
    top_substitute: p.topSubstitute,
    status: p.status,
  }));

  try {
    const aiRecs = await getPhonemeWordRecommendationsAI({
      phoneme_targets: phonemeTargets,
      limit_per_phoneme: limit,
      offset,
      exclude_words: [],
    });

    const groups = (aiRecs.groups || []).map((group) => {
      const profileMatch = difficultyProfiles.find(
        (p) => p.targetPhoneme === group.target_phoneme
      );
      return {
        ...group,
        errorOccurrences: profileMatch?.errorOccurrences || 0,
        averageConfidence: profileMatch?.averageConfidence || 0,
        struggleExamples: (profileMatch?.struggleWords || []).slice(0, 3).map((w) => w.word),
        words: (group.words || []).map((wObj) => ({
          ...wObj,
          isSaved: savedSet.has(wObj.word.toLowerCase()),
        })),
      };
    });

    return res.json({
      hasIdentifiedDifficulties: true,
      groups,
    });
  } catch (err) {
    console.warn("Guide recommendations lookup error:", err.message);
    return res.json({
      hasIdentifiedDifficulties: true,
      groups: difficultyProfiles.slice(0, 3).map((p) => ({
        target_phoneme: p.targetPhoneme,
        sound_label: p.soundLabel,
        top_substitute: p.topSubstitute,
        status: p.status,
        articulation_cue: p.articulationTip?.tonguePlacement || "",
        total_available: (p.struggleWords || []).length,
        has_more: false,
        errorOccurrences: p.errorOccurrences,
        averageConfidence: p.averageConfidence,
        struggleExamples: (p.struggleWords || []).slice(0, 3).map((w) => w.word),
        words: (p.struggleWords || []).map((w) => ({
          word: w.word,
          ipa: `/${(w.expectedPhonemes || []).join(" ")}/`,
          phonemes: w.expectedPhonemes || [],
          syllable_count: 1,
          isSaved: savedSet.has(w.word.toLowerCase()),
        })),
      })),
    });
  }
});

// POST /api/guide/assess
const assessIndependentWord = asyncHandler(async (req, res) => {
  const { targetText, language = "en", observedTranscript = null } = req.body;
  if (!targetText || !targetText.toString().trim()) {
    res.status(400);
    throw new Error("targetText is required");
  }

  const audioPath = req.file?.path || null;
  const fallbackTranscript =
    observedTranscript && observedTranscript.toString().trim()
      ? observedTranscript.toString().trim()
      : null;

  if (!audioPath && !fallbackTranscript) {
    res.status(400);
    throw new Error("Please record your pronunciation before running assessment.");
  }

  const cleanTarget = targetText.toString().trim();
  const assessment = await assessPhonemes(audioPath, cleanTarget, language, fallbackTranscript);

  const detection = await recordAndAnalyzePhonemeAttempt({
    userId: req.user._id,
    language,
    targetText: cleanTarget,
    assessmentResult: assessment,
  });

  // Update SavedWord progress if user has bookmarked this word
  if (assessment.is_reliable) {
    const score = Math.round(assessment.pronunciation_score || 0);
    const saved = await SavedWord.findOne({
      userId: req.user._id,
      word: cleanTarget.toLowerCase(),
      language,
    });
    if (saved) {
      saved.attemptsCount = (saved.attemptsCount || 0) + 1;
      saved.bestScore = saved.bestScore !== null ? Math.max(saved.bestScore, score) : score;
      await saved.save();
    }

    if (assessment.speech_detected) {
      const prog = await Progress.findOne({ userId: req.user._id });
      if (prog) {
        prog.xp = (prog.xp || 0) + (score >= 85 ? 15 : 8);
        prog.weeklyXp = (prog.weeklyXp || 0) + (score >= 85 ? 15 : 8);
        prog.lastPracticed = new Date();
        await prog.save();
      }
    }
  }

  res.status(201).json({
    assessment,
    newlyDetectedDifficulties: detection.newlyDetectedDifficulties || [],
  });
});

// GET /api/guide/saved
const getSavedWords = asyncHandler(async (req, res) => {
  const saved = await SavedWord.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json(saved);
});

// POST /api/guide/saved
const saveWordForPractice = asyncHandler(async (req, res) => {
  const { word, language = "en", ipa = "", phonemes = [], syllableCount = 1, targetPhoneme = "" } =
    req.body;

  if (!word || !word.toString().trim()) {
    res.status(400);
    throw new Error("Word is required");
  }

  const clean = word.toString().trim().toLowerCase();
  const saved = await SavedWord.findOneAndUpdate(
    { userId: req.user._id, word: clean, language },
    {
      $setOnInsert: {
        userId: req.user._id,
        word: clean,
        language,
        attemptsCount: 0,
      },
      $set: {
        ipa,
        phonemes,
        syllableCount,
        targetPhoneme,
      },
    },
    { upsert: true, new: true }
  );

  res.status(201).json(saved);
});

// DELETE /api/guide/saved/:id
const removeSavedWord = asyncHandler(async (req, res) => {
  const deleted = await SavedWord.findOneAndDelete({
    _id: req.params.id,
    userId: req.user._id,
  });
  if (!deleted) {
    res.status(404);
    throw new Error("Saved word not found");
  }
  res.json({ message: "Removed from saved practice list", id: req.params.id });
});

module.exports = {
  lookupWord,
  getPersonalizedWordRecommendations,
  assessIndependentWord,
  getSavedWords,
  saveWordForPractice,
  removeSavedWord,
};
