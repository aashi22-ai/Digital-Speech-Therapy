// Deterministic Unicode-NFC accent-preserving exact phrase validator & word diff.
// Keeps accented characters (e.g., French é, è, ê, ç and Hindi Devanagari matras) intact
// while normalizing harmless capitalization, punctuation, apostrophe variants, and whitespace.

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_RE = /[a-zA-ZÀ-ÿ]/;

function normalizePhraseText(text = "") {
  const nfc = String(text || "").normalize("NFC");
  const cleaned = nfc
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/[।॥-]/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return cleaned
    .split(" ")
    .map((tok) => tok.replace(/^'+|'+$/g, ""))
    .filter(Boolean)
    .join(" ");
}

function tokenizePhrase(text = "") {
  const normalized = normalizePhraseText(text);
  return normalized ? normalized.split(" ") : [];
}

// Myers / DP Levenshtein edit-script alignment producing Python difflib-equivalent opcodes
function computeWordDiff(targetText = "", transcript = "") {
  const targetWords = tokenizePhrase(targetText);
  const saidWords = tokenizePhrase(transcript);
  const m = targetWords.length;
  const n = saidWords.length;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (targetWords[i - 1] === saidWords[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const wordDiffReversed = [];
  const extraWordsReversed = [];
  let i = m;
  let j = n;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && targetWords[i - 1] === saidWords[j - 1]) {
      wordDiffReversed.push({ word: targetWords[i - 1], status: "correct" });
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      wordDiffReversed.push({ word: targetWords[i - 1], status: "different" });
      extraWordsReversed.push(saidWords[j - 1]);
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      wordDiffReversed.push({ word: targetWords[i - 1], status: "missing" });
      i--;
    } else {
      extraWordsReversed.push(saidWords[j - 1]);
      j--;
    }
  }

  return {
    wordDiff: wordDiffReversed.reverse(),
    extraWords: extraWordsReversed.reverse(),
    targetWords,
    saidWords,
  };
}

function validateExactPhrase(targetText = "", transcript = "", language = "en") {
  const { wordDiff, extraWords, targetWords, saidWords } = computeWordDiff(
    targetText,
    transcript
  );

  const expectedCount = targetWords.length;
  const saidCount = saidWords.length;
  const correctCount = wordDiff.filter((w) => w.status === "correct").length;
  const differentCount = wordDiff.filter((w) => w.status === "different").length;
  const missingCount = wordDiff.filter((w) => w.status === "missing").length;
  const extraCount = extraWords.length;

  if (saidWords.length === 0) {
    return {
      phraseMatched: false,
      validationStatus: "empty_or_unreliable",
      validationMessage:
        "No clear speech was detected. Please tap Retry and speak the exact sentence shown above.",
      wordDiff,
      extraWords,
      strictWordAccuracy: 0,
      matchedCount: 0,
      expectedCount,
    };
  }

  const targetHasDev = DEVANAGARI_RE.test(targetText || "");
  const saidHasDev = DEVANAGARI_RE.test(transcript || "");
  const saidHasLatin = LATIN_RE.test(transcript || "");

  if (targetHasDev && saidHasLatin && !saidHasDev) {
    return {
      phraseMatched: false,
      validationStatus: "wrong_language",
      validationMessage:
        "Incorrect phrase. Please speak the exact Hindi phrase shown above.",
      wordDiff: targetWords.map((w) => ({ word: w, status: "different" })),
      extraWords: saidWords,
      strictWordAccuracy: 0,
      matchedCount: 0,
      expectedCount,
    };
  }

  const exactSequenceMatch =
    expectedCount > 0 &&
    expectedCount === saidCount &&
    extraCount === 0 &&
    differentCount === 0 &&
    missingCount === 0 &&
    targetWords.every((w, idx) => w === saidWords[idx]);

  if (exactSequenceMatch) {
    return {
      phraseMatched: true,
      validationStatus: "accepted",
      validationMessage: "Exact target phrase matched.",
      wordDiff,
      extraWords: [],
      strictWordAccuracy: 100,
      matchedCount: expectedCount,
      expectedCount,
    };
  }

  const denominator = Math.max(1, expectedCount + extraCount);
  const strictWordAccuracy = Math.round((correctCount / denominator) * 1000) / 10;

  const sortedTarget = [...targetWords].sort().join(" ");
  const sortedSaid = [...saidWords].sort().join(" ");

  let validationStatus = "wrong_words";
  let validationMessage =
    "Incorrect phrase. Please speak the exact sentence shown above.";

  if (sortedTarget === sortedSaid && targetWords.join(" ") !== saidWords.join(" ")) {
    validationStatus = "wrong_order";
    validationMessage =
      "Incorrect phrase. The words were spoken out of order. Please speak the exact sentence shown above.";
  } else if (extraCount > 0 && missingCount === 0 && differentCount === 0) {
    validationStatus = "extra_words";
    validationMessage =
      "Incorrect phrase. Extra words were spoken. Please speak only the exact sentence shown above.";
  } else if (correctCount / Math.max(1, expectedCount) < 0.35) {
    validationStatus = "wrong_language_or_phrase";
    validationMessage =
      "Incorrect phrase. Please speak the exact sentence shown above.";
  } else if (missingCount > 0 && extraCount === 0 && differentCount === 0) {
    validationStatus = "incomplete";
    validationMessage =
      "Incorrect phrase. Some words were skipped. Please speak the complete sentence shown above.";
  }

  return {
    phraseMatched: false,
    validationStatus,
    validationMessage,
    wordDiff,
    extraWords,
    strictWordAccuracy,
    matchedCount: correctCount,
    expectedCount,
  };
}

module.exports = {
  normalizePhraseText,
  tokenizePhrase,
  computeWordDiff,
  validateExactPhrase,
};
