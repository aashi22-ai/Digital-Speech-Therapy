const PhonemeAttempt = require("../models/PhonemeAttempt");
const SpeechDifficultyProfile = require("../models/SpeechDifficultyProfile");
const PersonalizedExercise = require("../models/PersonalizedExercise");
const { generatePersonalizedExercisesAI } = require("./aiServiceClient");

const SOUND_LABELS = {
  "θ": "TH (voiceless)",
  "ð": "TH (voiced)",
  "ɹ": "R",
  "r": "R",
  "l": "L",
  "ʃ": "SH",
  "s": "S",
  "z": "Z",
  "v": "V",
  "w": "W",
  "f": "F",
  "tʃ": "CH",
  "dʒ": "J",
  "p": "P",
  "b": "B",
  "t": "T",
  "d": "D",
  "k": "K",
  "ɡ": "G",
  "ŋ": "NG",
};

const ARTICULATION_FALLBACK = {
  "θ": {
    tonguePlacement: "Place your tongue tip gently between your upper and lower front teeth.",
    airflow: "Blow a steady, soft stream of unvoiced air over your tongue tip.",
    practiceCue: "Keep your tongue between your teeth rather than tapping behind the teeth like /t/.",
  },
  "ð": {
    tonguePlacement: "Touch your tongue tip lightly to the bottom edge of your upper front teeth.",
    airflow: "Let voiced air vibrate gently between your tongue and upper teeth.",
    practiceCue: "Keep contact gentle rather than pressing firmly against the ridge like /d/.",
  },
  "ɹ": {
    tonguePlacement: "Bunch or curl the middle of your tongue gently upward without touching the roof.",
    airflow: "Keep air flowing down the center with relaxed, lightly rounded lips.",
    practiceCue: "Keep your tongue tip free so it does not touch the gum ridge like /l/.",
  },
  "ʃ": {
    tonguePlacement: "Lift your tongue blade slightly behind the tooth ridge and round your lips softly.",
    airflow: "Push a wide, calm stream of air steadily across your tongue.",
    practiceCue: "Keep the air stream wide and soft rather than sharp and narrow like /s/.",
  },
  "v": {
    tonguePlacement: "Rest your upper front teeth lightly on your lower lip.",
    airflow: "Send gentle voiced air through the soft gap between top teeth and lower lip.",
    practiceCue: "Let your top teeth touch your lower lip so lips don't round into /w/.",
  },
};

function getSoundLabel(phoneme) {
  return SOUND_LABELS[phoneme] || (phoneme || "").toUpperCase();
}

function getFallbackArticulation(phoneme) {
  return (
    ARTICULATION_FALLBACK[phoneme] || {
      tonguePlacement: `Focus on steady tongue and lip placement for the /${phoneme}/ sound.`,
      airflow: "Maintain smooth, even breath support as you release the sound.",
      practiceCue: `Slow down slightly before /${phoneme}/ to give each phoneme full clarity.`,
    }
  );
}

function buildFriendlyPatternMessage(profile) {
  const words = (profile.struggleWords || [])
    .slice(0, 3)
    .map((w) => w.word.toUpperCase());
  const shortLabel = getSoundLabel(profile.targetPhoneme).replace(/\s*\(.*?\)/, "");
  if (words.length >= 2) {
    return `We noticed that the ${shortLabel} sound may be difficult for you in words such as ${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}. Let's practice it with a few short exercises.`;
  }
  if (words.length === 1) {
    return `We noticed that the ${shortLabel} sound may need a little extra practice in words like ${words[0]}. Let's work through a few quick drills together.`;
  }
  return `We noticed a recurring pattern around the ${shortLabel} sound. Let's strengthen it with a few tailored short exercises.`;
}

async function ensureExercisesForProfile(profile, requestedLevels = null) {
  const levelsNeeded = requestedLevels || [1, 2, 3, 4, 5];
  const existing = await PersonalizedExercise.find({
    userId: profile.userId,
    profileId: profile._id,
  }).lean();

  const existingLevels = new Set(existing.map((e) => e.level));
  const missingLevels = levelsNeeded.filter((lvl) => !existingLevels.has(lvl));
  if (missingLevels.length === 0) {
    return existing;
  }

  const struggleWords = (profile.struggleWords || []).map((w) => w.word);
  const excludeTitles = existing.map((e) => e.title);

  let aiResult;
  try {
    aiResult = await generatePersonalizedExercisesAI({
      target_phoneme: profile.targetPhoneme,
      observed_phoneme: profile.topSubstitute,
      struggle_words: struggleWords,
      levels: missingLevels,
      language: profile.language || "en",
      mastery_score: profile.currentAccuracy || 0,
      exclude_titles: excludeTitles,
    });
  } catch (err) {
    console.warn("Personalized exercise AI service unreachable, using local template:", err.message);
    const tip = getFallbackArticulation(profile.targetPhoneme);
    const primaryWord = struggleWords[0] || "practice";
    aiResult = {
      sound_label: profile.soundLabel || getSoundLabel(profile.targetPhoneme),
      articulation_guide: {
        tongue_placement: tip.tonguePlacement,
        airflow: tip.airflow,
        practice_cue: tip.practiceCue,
      },
      exercises: missingLevels.map((lvl) => ({
        level: lvl,
        level_name: ["Sound Awareness", "Minimal Pairs", "Word Practice", "Sentence Practice", "Free Conversation"][lvl - 1],
        exercise_type: ["awareness", "minimal-pair", "word", "sentence", "conversation"][lvl - 1],
        title: `${getSoundLabel(profile.targetPhoneme)} Level ${lvl}: ${primaryWord}`,
        prompt: `Practice the /${profile.targetPhoneme}/ sound clearly in '${primaryWord}'.`,
        target_text: primaryWord,
        phonetic_guide: `/${profile.targetPhoneme}/`,
        articulation_cues: `${tip.tonguePlacement} ${tip.airflow}`,
        focus_words: struggleWords.slice(0, 3),
        contrast_pair: null,
      })),
    };
  }

  if (aiResult.articulation_guide) {
    profile.articulationTip = {
      tonguePlacement: aiResult.articulation_guide.tongue_placement || "",
      airflow: aiResult.articulation_guide.airflow || "",
      practiceCue: aiResult.articulation_guide.practice_cue || "",
    };
    await profile.save();
  }

  const docsToCreate = (aiResult.exercises || []).map((ex) => ({
    userId: profile.userId,
    profileId: profile._id,
    targetPhoneme: profile.targetPhoneme,
    observedPhoneme: profile.topSubstitute,
    soundLabel: aiResult.sound_label || profile.soundLabel,
    language: profile.language || "en",
    level: ex.level,
    levelName: ex.level_name,
    exerciseType: ex.exercise_type,
    title: ex.title,
    prompt: ex.prompt,
    targetText: ex.target_text,
    phoneticGuide: ex.phonetic_guide || "",
    articulationCues: ex.articulation_cues || "",
    focusWords: ex.focus_words || [],
    contrastPair: ex.contrast_pair
      ? {
          targetWord: ex.contrast_pair.target_word || "",
          contrastWord: ex.contrast_pair.contrast_word || "",
          targetPhonemes: ex.contrast_pair.target_phonemes || [],
          contrastPhonemes: ex.contrast_pair.contrast_phonemes || [],
        }
      : undefined,
  }));

  if (docsToCreate.length > 0) {
    await PersonalizedExercise.insertMany(docsToCreate);
  }

  return PersonalizedExercise.find({
    userId: profile.userId,
    profileId: profile._id,
  })
    .sort({ level: 1, createdAt: 1 })
    .lean();
}

/**
 * Records a PhonemeAttempt and evaluates whether multi-attempt evidence establishes
 * or resolves a recurring phoneme difficulty pattern.
 */
async function recordAndAnalyzePhonemeAttempt({
  userId,
  attemptId = null,
  exerciseId = null,
  personalizedExerciseId = null,
  language = "en",
  targetText,
  assessmentResult,
}) {
  const mappedWordAssessments = (assessmentResult.word_assessments || []).map((wa) => ({
    intendedWord: wa.intended_word,
    recognizedWord: wa.recognized_word || "",
    status: wa.status || "correct",
    expectedPhonemes: wa.expected_phonemes || [],
    observedPhonemes: wa.observed_phonemes || [],
    phonemeEvents: wa.phoneme_events || [],
    wordAccuracy: wa.word_accuracy ?? 100,
    confidence: wa.confidence ?? 0,
  }));

  const savedAttempt = await PhonemeAttempt.create({
    userId,
    attemptId,
    exerciseId,
    personalizedExerciseId,
    language: assessmentResult.language || language,
    targetText,
    recognizedTranscript: assessmentResult.recognized_transcript || "",
    pronunciationScore: assessmentResult.pronunciation_score ?? 0,
    assessmentConfidence: assessmentResult.confidence ?? 0,
    acousticQuality: assessmentResult.acoustic_quality ?? 0,
    isReliable: Boolean(assessmentResult.is_reliable),
    noiseDetected: Boolean(assessmentResult.noise_detected),
    speechDetected: assessmentResult.speech_detected !== false,
    assessmentStatus: assessmentResult.assessment_status || "assessed",
    wordAssessments: mappedWordAssessments,
  });

  // Gate: Do NOT diagnose or alter difficulty profiles from unreliable/noisy/silent/unsupported audio!
  if (
    !assessmentResult.supported ||
    !assessmentResult.is_reliable ||
    assessmentResult.noise_detected ||
    !assessmentResult.speech_detected ||
    (assessmentResult.confidence ?? 0) < 0.55
  ) {
    return {
      phonemeAttempt: savedAttempt,
      newlyDetectedDifficulties: [],
      updatedProfiles: [],
      reliable: false,
      uncertaintyReason: assessmentResult.message || "Low assessment confidence; pattern profile unchanged.",
    };
  }

  // Aggregate per-target-phoneme performance within this reliable attempt
  const phonemeSummary = new Map();
  for (const wa of mappedWordAssessments) {
    for (const ev of wa.phonemeEvents) {
      if (!ev.expected) continue;
      // Ignore vowel-length variation when grouping consonant/primary targets, focus on key phonemes
      const targetP = ev.expected;
      if (!phonemeSummary.has(targetP)) {
        phonemeSummary.set(targetP, {
          total: 0,
          errors: 0,
          omissions: 0,
          substitutions: [],
          words: [],
        });
      }
      const entry = phonemeSummary.get(targetP);
      entry.total += 1;
      if (ev.type === "substitution") {
        entry.errors += 1;
        entry.substitutions.push({ observed: ev.observed, word: wa.intendedWord, wa });
      } else if (ev.type === "omission") {
        entry.errors += 1;
        entry.omissions += 1;
        entry.substitutions.push({ observed: null, word: wa.intendedWord, wa });
      }
      entry.words.push(wa);
    }
  }

  const newlyDetectedDifficulties = [];
  const updatedProfiles = [];

  for (const [targetPhoneme, stats] of phonemeSummary.entries()) {
    // Only monitor or create profiles for phonemes that have errors OR already exist in user's profile
    let profile = await SpeechDifficultyProfile.findOne({
      userId,
      language: assessmentResult.language || language,
      targetPhoneme,
    });

    if (!profile && stats.errors === 0) {
      continue;
    }

    const attemptAccuracy = Math.round(((stats.total - stats.errors) / Math.max(1, stats.total)) * 100);
    const conf = assessmentResult.confidence ?? 0.8;

    if (!profile) {
      profile = new SpeechDifficultyProfile({
        userId,
        language: assessmentResult.language || language,
        targetPhoneme,
        soundLabel: getSoundLabel(targetPhoneme),
        articulationTip: getFallbackArticulation(targetPhoneme),
      });
    }

    const previousStatus = profile.status;
    profile.totalOccurrences += stats.total;
    profile.errorOccurrences += stats.errors;
    profile.omissionCount += stats.omissions;
    profile.confidenceSum += conf;
    profile.lastAssessedAt = new Date();

    // Record accuracy trajectory point (retain last 30 points)
    profile.recentAccuracyHistory.push({
      accuracy: attemptAccuracy,
      confidence: conf,
      recordedAt: new Date(),
    });
    if (profile.recentAccuracyHistory.length > 30) {
      profile.recentAccuracyHistory = profile.recentAccuracyHistory.slice(-30);
    }

    const historyCount = profile.recentAccuracyHistory.length;
    profile.averageConfidence = Number((profile.confidenceSum / Math.max(1, historyCount)).toFixed(2));

    // Recent window accuracy (last 4 assessments)
    const recentSlice = profile.recentAccuracyHistory.slice(-4);
    const recentAvgAcc = Math.round(
      recentSlice.reduce((sum, pt) => sum + pt.accuracy, 0) / Math.max(1, recentSlice.length)
    );
    profile.currentAccuracy = recentAvgAcc;

    // Track substitute counts and distinct struggle words
    for (const errItem of stats.substitutions) {
      if (errItem.observed) {
        const existingSub = profile.substituteStats.find(
          (s) => s.observedPhoneme === errItem.observed
        );
        if (existingSub) {
          existingSub.count += 1;
          existingSub.confidenceSum += conf;
        } else {
          profile.substituteStats.push({
            observedPhoneme: errItem.observed,
            count: 1,
            confidenceSum: conf,
          });
        }
      }

      const wordClean = errItem.wa.intendedWord;
      const existingWord = profile.struggleWords.find((w) => w.word === wordClean);
      if (existingWord) {
        existingWord.attemptCount += 1;
        existingWord.recognizedWord = errItem.wa.recognizedWord;
        existingWord.expectedPhonemes = errItem.wa.expectedPhonemes;
        existingWord.observedPhonemes = errItem.wa.observedPhonemes;
        existingWord.lastSeenAt = new Date();
      } else {
        profile.struggleWords.push({
          word: wordClean,
          recognizedWord: errItem.wa.recognizedWord,
          expectedPhonemes: errItem.wa.expectedPhonemes,
          observedPhonemes: errItem.wa.observedPhonemes,
          attemptCount: 1,
          lastSeenAt: new Date(),
        });
      }
    }

    // Recompute topSubstitute
    if (profile.substituteStats.length > 0) {
      profile.substituteStats.sort((a, b) => b.count - a.count);
      profile.topSubstitute = profile.substituteStats[0].observedPhoneme;
    }

    // Pattern Detection Rules (requires repeated multi-attempt evidence; never triggers on 1 mistake):
    const distinctStruggleWords = profile.struggleWords.length;
    const errorRate = profile.errorOccurrences / Math.max(1, profile.totalOccurrences);
    const hasMultiAttemptEvidence =
      profile.averageConfidence >= 0.6 &&
      errorRate >= 0.35 &&
      ((profile.errorOccurrences >= 2 && distinctStruggleWords >= 2) ||
        profile.errorOccurrences >= 3);

    const isTrackedForMastery =
      previousStatus === "active_difficulty" ||
      previousStatus === "improving" ||
      previousStatus === "mastered";

    if (
      isTrackedForMastery &&
      recentSlice.length >= 4 &&
      recentAvgAcc >= 92
    ) {
      profile.status = "mastered";
      profile.improvedAt = profile.improvedAt || new Date();
    } else if (
      isTrackedForMastery &&
      recentSlice.length >= 3 &&
      recentAvgAcc >= 85
    ) {
      profile.status = "improving";
      profile.improvedAt = profile.improvedAt || new Date();
    } else if (hasMultiAttemptEvidence && (stats.errors > 0 || previousStatus === "active_difficulty")) {
      profile.status = "active_difficulty";
    }

    await profile.save();
    updatedProfiles.push(profile);

    if (profile.status === "active_difficulty") {
      // Automatically generate targeted Level 1-5 exercises when a difficulty becomes active
      await ensureExercisesForProfile(profile);
      if (previousStatus !== "active_difficulty") {
        newlyDetectedDifficulties.push({
          targetPhoneme: profile.targetPhoneme,
          soundLabel: profile.soundLabel,
          topSubstitute: profile.topSubstitute,
          friendlyMessage: buildFriendlyPatternMessage(profile),
          articulationTip: profile.articulationTip,
          struggleWords: profile.struggleWords.slice(0, 5),
        });
      }
    }
  }

  return {
    phonemeAttempt: savedAttempt,
    newlyDetectedDifficulties,
    updatedProfiles,
    reliable: true,
    uncertaintyReason: null,
  };
}

module.exports = {
  getSoundLabel,
  getFallbackArticulation,
  buildFriendlyPatternMessage,
  ensureExercisesForProfile,
  recordAndAnalyzePhonemeAttempt,
};
