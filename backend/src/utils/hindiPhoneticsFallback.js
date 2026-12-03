// Deterministic Devanagari Hindi phonetic similarity matcher used as reliable
// backend fallback when the Python AI service is cold-starting or unreachable.

const DEVANAGARI_TOKEN_RE = /[\u0901-\u0963\u0966-\u097F]+/g;

const VARGA_GROUPS = {};
Object.entries({
  velar: "कखगघङ",
  palatal: "चछजझञश",
  retroflex: "टठडढणषड़ढ़",
  dental: "तथदधनस",
  labial: "पफबभमव",
  liquid: "यरल",
  glottal: "ह",
}).forEach(([group, chars]) => {
  for (const ch of chars) VARGA_GROUPS[ch] = group;
});

const CONSONANTS = new Set("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहड़ढ़".split(""));
const MATRAS = new Set("अआइईउऊऋएऐओऔािीुूृेैोौंःँ".split(""));
const STOP_HINDI = new Set(["है", "हैं", "हूँ", "हो", "और", "एक", "में", "से", "को", "का", "की", "के", "पर", "तो"]);

const HINDI_LEXICON = [
  ["नमन", "naman", "salutation / bow"],
  ["नमक", "namak", "salt"],
  ["नमकीन", "namkeen", "savory snack"],
  ["ममता", "mamta", "affection"],
  ["सस्ता", "sasta", "inexpensive"],
  ["रास्ता", "raasta", "path / road"],
  ["बस्ता", "basta", "school bag"],
  ["हंसते", "hanste", "laughing"],
  ["नाम", "naam", "name"],
  ["काम", "kaam", "work"],
  ["शाम", "shaam", "evening"],
  ["दाम", "daam", "price"],
  ["राम", "raam", "Ram"],
  ["आम", "aam", "mango"],
  ["ताला", "taala", "lock"],
  ["थाला", "thaala", "tray"],
  ["थाली", "thaali", "plate"],
  ["ताली", "taali", "clap"],
  ["दान", "daan", "charity"],
  ["धान", "dhaan", "paddy"],
  ["दिन", "din", "day"],
  ["दिल", "dil", "heart"],
  ["तन", "tan", "body"],
  ["धन", "dhan", "wealth"],
  ["मन", "man", "mind"],
  ["वन", "van", "forest"],
  ["आना", "aana", "to come"],
  ["जाना", "jaana", "to go"],
  ["खाना", "khaana", "food / to eat"],
  ["गाना", "gaana", "song / to sing"],
  ["पाना", "paana", "to receive"],
  ["कल", "kal", "tomorrow / yesterday"],
  ["कलम", "kalam", "pen"],
  ["कमल", "kamal", "lotus"],
  ["कदम", "kadam", "step"],
  ["गरम", "garam", "warm / hot"],
  ["नरम", "naram", "soft"],
  ["घर", "ghar", "home"],
  ["खुश", "khush", "happy"],
  ["खुशी", "khushi", "happiness"],
  ["सुखी", "sukhi", "content"],
  ["दुखी", "dukhi", "sad"],
  ["किताब", "kitaab", "book"],
  ["हिसाब", "hisaab", "calculation"],
  ["गुलाब", "gulaab", "rose"],
  ["कैसे", "kaise", "how"],
  ["जैसे", "jaise", "like / as"],
  ["वैसे", "waise", "like that"],
  ["ऐसे", "aise", "like this"],
  ["पैसे", "paise", "money"],
  ["चाय", "chaay", "tea"],
  ["राय", "raay", "opinion"],
  ["गाय", "gaay", "cow"],
  ["चल", "chal", "walk / move"],
  ["जल", "jal", "water"],
  ["फल", "phal", "fruit"],
  ["पल", "pal", "moment"],
  ["शहर", "shahar", "city"],
  ["नहर", "nahar", "canal"],
  ["लहर", "lahar", "wave"],
  ["मेरा", "mera", "my / mine"],
  ["तेरा", "tera", "your / yours"],
  ["सवेरा", "savera", "morning"],
  ["पानी", "paani", "water"],
  ["रानी", "raani", "queen"],
  ["कहानी", "kahaani", "story"],
  ["नानी", "naani", "grandmother"],
  ["फूल", "phool", "flower"],
  ["धूल", "dhool", "dust"],
  ["भूल", "bhool", "mistake"],
  ["राहुल", "rahul", "Rahul"],
  ["बाहर", "baahar", "outside"],
  ["आदर", "aadar", "respect"],
  ["अदरक", "adrak", "ginger"],
  ["सड़क", "sadak", "road"],
  ["चमक", "chamak", "shine"],
  ["पलक", "palak", "eyelid"],
  ["मिलना", "milna", "to meet"],
  ["खिलना", "khilna", "to bloom"],
  ["मिलकर", "milkar", "together"],
  ["चलकर", "chalkar", "by walking"],
  ["हंसकर", "hanskar", "smilingly"],
  ["बहुत", "bahut", "very / much"],
  ["चाहत", "chaahat", "desire"],
  ["राहत", "raahat", "relief"],
  ["आज", "aaj", "today"],
  ["ताज", "taaj", "crown"],
  ["आवाज", "aawaaz", "voice / sound"],
  ["प्यार", "pyaar", "love"],
  ["चार", "chaar", "four"],
  ["हार", "haar", "necklace / defeat"],
];

function extractHindiWords(text = "") {
  const nfc = String(text || "").normalize("NFC");
  const matches = nfc.match(DEVANAGARI_TOKEN_RE) || [];
  const seen = new Set();
  const list = [];
  for (const tok of matches) {
    if (tok.length < 2 || seen.has(tok)) continue;
    seen.add(tok);
    list.push(tok);
  }
  const content = list.filter((w) => !STOP_HINDI.has(w));
  return content.length > 0 ? content : list;
}

function getPhoneticSignature(word) {
  const chars = Array.from(word);
  const consonants = chars.filter((c) => CONSONANTS.has(c));
  const matras = chars.filter((c) => MATRAS.has(c));
  const vargas = consonants.map((c) => VARGA_GROUPS[c]).filter(Boolean);
  return {
    consonants: new Set(consonants),
    matras: new Set(matras),
    vargas: new Set(vargas),
    firstC: consonants[0] || chars[0] || "",
    lastC: consonants[consonants.length - 1] || chars[chars.length - 1] || "",
    ending2: word.slice(-2),
    len: chars.length,
  };
}

function generateDeterministicHindiSimilarWords(targetText = "", focusWord = "", count = 6) {
  const candidates = extractHindiWords(targetText);
  const cleanFocusRaw = String(focusWord || "").normalize("NFC").trim();
  const focusMatches = cleanFocusRaw.match(DEVANAGARI_TOKEN_RE);
  const selectedFocus =
    (focusMatches && focusMatches[0]) || candidates[0] || "नमस्ते";

  const f1 = getPhoneticSignature(selectedFocus);

  const scored = HINDI_LEXICON.filter(([w]) => w.normalize("NFC") !== selectedFocus).map(
    ([word, transliteration, meaning]) => {
      const w = word.normalize("NFC");
      const f2 = getPhoneticSignature(w);
      let score = 0;
      const reasons = [];

      const sharedCons = [...f1.consonants].filter((c) => f2.consonants.has(c));
      if (sharedCons.length > 0) {
        score += sharedCons.length * 3;
        reasons.push(`Shared consonant /${sharedCons.slice(0, 2).join(", ")}/`);
      }

      if (f1.ending2 && f1.ending2.length >= 2 && f1.ending2 === f2.ending2) {
        score += 4.5;
        reasons.push(`Rhyming ending '-${f1.ending2}'`);
      } else if (f1.lastC === f2.lastC) {
        score += 2;
      }

      if (f1.firstC === f2.firstC) {
        score += 2.2;
      } else if (VARGA_GROUPS[f1.firstC] && VARGA_GROUPS[f1.firstC] === VARGA_GROUPS[f2.firstC]) {
        score += 2.6;
        reasons.push(`Articulatory contrast (${f1.firstC} vs ${f2.firstC})`);
      }

      const sharedMatras = [...f1.matras].filter((m) => f2.matras.has(m));
      if (sharedMatras.length > 0) {
        score += lenScore(sharedMatras.length);
        reasons.push("Similar vowel matra pattern");
      }

      score -= Math.min(2.5, Math.abs(f1.len - f2.len) * 0.45);

      return {
        score,
        word: w,
        transliteration,
        phonetic_reason: reasons[0] || "Similar Hindi syllable & consonant rhythm",
        meaning,
      };
    }
  );

  scored.sort((a, b) => b.score - a.score);

  return {
    language: "hi",
    asr_lang: "hi-IN",
    tts_lang: "hi-IN",
    focus_word: selectedFocus,
    available_focus_words: candidates,
    similar_words: scored.slice(0, count).map(({ score, ...rest }) => rest),
    source: "lexicon-phonetic",
  };
}

function lenScore(n) {
  return n * 2;
}

module.exports = { extractHindiWords, generateDeterministicHindiSimilarWords };
