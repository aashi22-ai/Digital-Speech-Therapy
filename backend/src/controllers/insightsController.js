const asyncHandler = require("express-async-handler");
const PhonemeAttempt = require("../models/PhonemeAttempt");
const SpeechDifficultyProfile = require("../models/SpeechDifficultyProfile");
const PersonalizedExercise = require("../models/PersonalizedExercise");
const Progress = require("../models/Progress");
const { assessPhonemes } = require("../services/aiServiceClient");
const {
  buildFriendlyPatternMessage,
  ensureExercisesForProfile,
  recordAndAnalyzePhonemeAttempt,
} = require("../services/patternDetectionService");

// GET /api/insights
const getMySpeechInsights = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const [profiles, attempts, existingExercises] = await Promise.all([
    SpeechDifficultyProfile.find({ userId }).sort({ errorOccurrences: -1, lastAssessedAt: -1 }),
    PhonemeAttempt.find({ userId }).sort({ createdAt: 1 }).limit(60).lean(),
    PersonalizedExercise.find({ userId }).sort({ level: 1, createdAt: 1 }).lean(),
  ]);

  // Ensure any active difficulty automatically has exercises generated
  let exercises = existingExercises;
  const profilesNeedingGen = profiles.filter(
    (p) =>
      p.status === "active_difficulty" &&
      !exercises.some((ex) => ex.profileId?.toString() === p._id.toString())
  );

  if (profilesNeedingGen.length > 0) {
    for (const prof of profilesNeedingGen) {
      await ensureExercisesForProfile(prof);
    }
    exercises = await PersonalizedExercise.find({ userId })
      .sort({ level: 1, createdAt: 1 })
      .lean();
  }

  const activeProfiles = profiles.filter((p) => p.status === "active_difficulty");
  const improvedProfiles = profiles.filter(
    (p) => p.status === "improving" || p.status === "mastered"
  );
  const monitoringProfiles = profiles.filter((p) => p.status === "monitoring");

  const frequentlyMispronouncedSounds = activeProfiles.map((p) => ({
    _id: p._id,
    targetPhoneme: p.targetPhoneme,
    soundLabel: p.soundLabel,
    language: p.language,
    topSubstitute: p.topSubstitute,
    totalOccurrences: p.totalOccurrences,
    errorOccurrences: p.errorOccurrences,
    errorRate: Math.round((p.errorOccurrences / Math.max(1, p.totalOccurrences)) * 100),
    currentAccuracy: p.currentAccuracy,
    averageConfidence: p.averageConfidence,
    currentLevel: p.currentLevel,
    status: p.status,
    articulationTip: p.articulationTip,
    friendlyMessage: buildFriendlyPatternMessage(p),
    struggleWords: p.struggleWords.slice(0, 6),
    lastAssessedAt: p.lastAssessedAt,
  }));

  // Substitution patterns derived strictly from stored reliable phoneme events
  const substitutionPatterns = [];
  for (const p of profiles) {
    if (p.status === "monitoring" && p.errorOccurrences < 2) continue;
    for (const sub of p.substituteStats || []) {
      substitutionPatterns.push({
        targetPhoneme: p.targetPhoneme,
        soundLabel: p.soundLabel,
        observedPhoneme: sub.observedPhoneme,
        count: sub.count,
        averageConfidence: Number((sub.confidenceSum / Math.max(1, sub.count)).toFixed(2)),
        status: p.status,
        exampleWords: (p.struggleWords || []).slice(0, 3).map((w) => w.word),
      });
    }
  }
  substitutionPatterns.sort((a, b) => b.count - a.count);

  // Words that need more practice with expected vs observed phonemes
  const wordsMap = new Map();
  for (const p of [...activeProfiles, ...monitoringProfiles]) {
    for (const sw of p.struggleWords || []) {
      const key = sw.word.toLowerCase();
      if (!wordsMap.has(key) || wordsMap.get(key).attemptCount < sw.attemptCount) {
        wordsMap.set(key, {
          word: sw.word,
          recognizedWord: sw.recognizedWord,
          expectedPhonemes: sw.expectedPhonemes,
          observedPhonemes: sw.observedPhonemes,
          attemptCount: sw.attemptCount,
          targetPhoneme: p.targetPhoneme,
          soundLabel: p.soundLabel,
          lastSeenAt: sw.lastSeenAt,
        });
      }
    }
  }
  const wordsNeedingPractice = Array.from(wordsMap.values())
    .sort((a, b) => b.attemptCount - a.attemptCount)
    .slice(0, 12);

  // Real assessment confidence summary
  const reliableAttempts = attempts.filter((a) => a.isReliable);
  const uncertainAttempts = attempts.filter((a) => !a.isReliable);
  const avgConfidence =
    attempts.length > 0
      ? Number(
          (
            attempts.reduce((sum, a) => sum + (a.assessmentConfidence || 0), 0) /
            attempts.length
          ).toFixed(2)
        )
      : 0;

  // Chronological improvement-over-time dataset from actual recorded attempts
  const improvementOverTime = reliableAttempts.slice(-20).map((a, idx) => ({
    label: `#${idx + 1}`,
    date: a.createdAt,
    pronunciationScore: Math.round(a.pronunciationScore || 0),
    confidence: Math.round((a.assessmentConfidence || 0) * 100),
    targetText: a.targetText,
  }));

  const recentlyImprovedSounds = improvedProfiles.map((p) => ({
    _id: p._id,
    targetPhoneme: p.targetPhoneme,
    soundLabel: p.soundLabel,
    status: p.status,
    currentAccuracy: p.currentAccuracy,
    averageConfidence: p.averageConfidence,
    improvedAt: p.improvedAt,
    recentAccuracyHistory: p.recentAccuracyHistory,
  }));

  res.json({
    hasSufficientData: reliableAttempts.length > 0,
    totalAssessments: attempts.length,
    reliableAssessments: reliableAttempts.length,
    uncertainAssessments: uncertainAttempts.length,
    averageConfidence: avgConfidence,
    frequentlyMispronouncedSounds,
    monitoringSounds: monitoringProfiles.map((p) => ({
      targetPhoneme: p.targetPhoneme,
      soundLabel: p.soundLabel,
      errorOccurrences: p.errorOccurrences,
      distinctWords: p.struggleWords.length,
      averageConfidence: p.averageConfidence,
      note: "Observing more attempts before confirming a recurring pattern.",
    })),
    substitutionPatterns,
    wordsNeedingPractice,
    improvementOverTime,
    recentlyImprovedSounds,
    recommendedExercises: exercises,
  });
});

// POST /api/insights/generate
const generateExercisesForDifficulty = asyncHandler(async (req, res) => {
  const { targetPhoneme, levels, language = "en" } = req.body;
  if (!targetPhoneme) {
    res.status(400);
    throw new Error("targetPhoneme is required");
  }

  let profile = await SpeechDifficultyProfile.findOne({
    userId: req.user._id,
    targetPhoneme,
    language,
  });

  if (!profile) {
    res.status(404);
    throw new Error("No difficulty profile found for this phoneme yet.");
  }

  const requested = Array.isArray(levels) && levels.length > 0 ? levels : [1, 2, 3, 4, 5];
  const exercises = await ensureExercisesForProfile(profile, requested);
  res.json({ profile, exercises });
});

// POST /api/insights/practice/:personalizedExerciseId/attempt
const submitPersonalizedAttempt = asyncHandler(async (req, res) => {
  const ex = await PersonalizedExercise.findById(req.params.personalizedExerciseId);
  if (!ex || ex.userId.toString() !== req.user._id.toString()) {
    res.status(404);
    throw new Error("Personalized exercise not found");
  }

  const audioPath = req.file?.path || null;
  const fallbackTranscript = (req.body.observedTranscript || "").trim() || null;

  if (!audioPath && !fallbackTranscript) {
    res.status(400);
    throw new Error("Please record your voice before submitting.");
  }

  const assessment = await assessPhonemes(audioPath, ex.targetText, ex.language, fallbackTranscript);
  const detection = await recordAndAnalyzePhonemeAttempt({
    userId: req.user._id,
    personalizedExerciseId: ex._id,
    language: ex.language,
    targetText: ex.targetText,
    assessmentResult: assessment,
  });

  const score = Math.round(assessment.pronunciation_score || 0);
  ex.attemptsCount = (ex.attemptsCount || 0) + 1;

  let nextLevelUnlocked = null;
  if (assessment.is_reliable) {
    ex.latestScore = score;
    ex.bestScore = Math.max(ex.bestScore || 0, score);
    if (score >= 75) {
      ex.status = "completed";
      ex.completedAt = ex.completedAt || new Date();
    } else if (ex.status === "recommended") {
      ex.status = "in_progress";
    }
  }
  await ex.save();

  // Adaptive difficulty adjustment on associated profile
  const profile = await SpeechDifficultyProfile.findById(ex.profileId);
  if (profile && assessment.is_reliable && score >= 80 && ex.level >= profile.currentLevel) {
    if (profile.currentLevel < 5) {
      profile.currentLevel = Math.min(5, ex.level + 1);
      await profile.save();
      await ensureExercisesForProfile(profile, [profile.currentLevel]);
      nextLevelUnlocked = profile.currentLevel;
    }
  }

  // Update XP & Practice stats cleanly if reliable speech was detected
  if (assessment.speech_detected && assessment.is_reliable) {
    const xpGain = score >= 85 ? 20 : 10;
    const prog = await Progress.findOne({ userId: req.user._id });
    if (prog) {
      prog.xp = (prog.xp || 0) + xpGain;
      prog.weeklyXp = (prog.weeklyXp || 0) + xpGain;
      prog.gems = (prog.gems || 0) + (score >= 80 ? 10 : 5);
      prog.lastPracticed = new Date();
      await prog.save();
    }
  }

  res.status(201).json({
    exercise: ex,
    assessment,
    profile,
    nextLevelUnlocked,
    newlyDetectedDifficulties: detection.newlyDetectedDifficulties || [],
  });
});

// POST /api/insights/assess
const assessCustomSpeech = asyncHandler(async (req, res) => {
  const { targetText, language = "en", observedTranscript = null } = req.body;
  if (!targetText) {
    res.status(400);
    throw new Error("targetText is required");
  }
  const audioPath = req.file?.path || null;
  const assessment = await assessPhonemes(audioPath, targetText, language, observedTranscript);
  const detection = await recordAndAnalyzePhonemeAttempt({
    userId: req.user._id,
    language,
    targetText,
    assessmentResult: assessment,
  });

  res.status(201).json({
    assessment,
    detection,
  });
});

module.exports = {
  getMySpeechInsights,
  generateExercisesForDifficulty,
  submitPersonalizedAttempt,
  assessCustomSpeech,
};
