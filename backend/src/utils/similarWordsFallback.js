// Deterministic multilingual rhyming / phonetic similarity matcher used as reliable
// backend fallback when the Python AI service is cold-starting or unreachable.
const { generateDeterministicHindiSimilarWords } = require("./hindiPhoneticsFallback");

const LANG_META = {
  en: { name: "English", bcp47: "en-US" },
  es: { name: "Spanish", bcp47: "es-ES" },
  fr: { name: "French", bcp47: "fr-FR" },
  de: { name: "German", bcp47: "de-DE" },
  hi: { name: "Hindi", bcp47: "hi-IN" },
  it: { name: "Italian", bcp47: "it-IT" },
  ja: { name: "Japanese", bcp47: "ja-JP" },
};

const STOP_WORDS = {
  en: new Set(["i", "a", "an", "the", "to", "in", "on", "of", "is", "am", "are", "and", "or", "it", "my", "you", "we"]),
  es: new Set(["el", "la", "los", "las", "un", "una", "y", "o", "de", "en", "a", "por", "es", "mi", "tu", "su", "te"]),
  fr: new Set(["le", "la", "les", "un", "une", "et", "ou", "de", "du", "des", "à", "en", "est", "suis", "je", "tu", "il", "vous", "nous"]),
  de: new Set(["der", "die", "das", "ein", "eine", "und", "oder", "in", "zu", "mit", "ist", "ich", "du", "sie", "es", "wir"]),
  it: new Set(["il", "lo", "la", "i", "gli", "le", "un", "una", "e", "o", "di", "a", "in", "è", "io", "tu", "mi"]),
  ja: new Set(["の", "に", "は", "を", "が", "と", "で", "て"]),
};

const LEXICONS = {
  en: [
    ["hello", "heh-LOH", "greeting"],
    ["below", "bih-LOH", "underneath"],
    ["fellow", "FEL-oh", "companion"],
    ["yellow", "YEL-oh", "color yellow"],
    ["mellow", "MEL-oh", "smooth and gentle"],
    ["pillow", "PIL-oh", "head cushion"],
    ["follow", "FOL-oh", "go after"],
    ["now", "now", "at this time"],
    ["how", "how", "in what way"],
    ["allow", "uh-LOW", "permit"],
    ["show", "shoh", "display"],
    ["know", "noh", "be aware"],
    ["flow", "floh", "smooth movement"],
    ["glow", "gloh", "soft light"],
    ["grow", "groh", "increase"],
    ["slow", "sloh", "not fast"],
    ["going", "GOH-ing", "moving"],
    ["doing", "DOO-ing", "performing"],
    ["flowing", "FLOH-ing", "moving smoothly"],
    ["showing", "SHOH-ing", "displaying"],
    ["growing", "GROH-ing", "increasing"],
    ["knowing", "NOH-ing", "understanding"],
    ["today", "tuh-DAY", "this day"],
    ["away", "uh-WAY", "at a distance"],
    ["stay", "stay", "remain"],
    ["say", "say", "speak"],
    ["may", "may", "might / month"],
    ["way", "way", "path"],
    ["day", "day", "24 hours"],
    ["play", "play", "have fun"],
    ["display", "dis-PLAY", "show"],
    ["holiday", "HOL-ih-day", "vacation day"],
    ["morning", "MOR-ning", "early day"],
    ["warning", "WOR-ning", "caution"],
    ["calling", "KAW-ling", "phoning"],
    ["falling", "FAW-ling", "dropping"],
    ["please", "pleez", "polite request"],
    ["breeze", "breez", "gentle wind"],
    ["cheese", "cheez", "dairy food"],
    ["trees", "treez", "plural of tree"],
    ["three", "three", "number 3"],
    ["free", "free", "without cost"],
    ["tree", "tree", "tall plant"],
    ["agree", "uh-GREE", "share a view"],
    ["name", "naym", "what someone is called"],
    ["same", "saym", "identical"],
    ["game", "gaym", "activity"],
    ["frame", "fraym", "border"],
    ["time", "tym", "clock measure"],
    ["rhyme", "rym", "matching ending sound"],
    ["house", "HOWSS", "home building"],
    ["mouse", "MOWSS", "small rodent"],
    ["welcome", "WEL-kum", "greet warmly"],
    ["seldom", "SEL-dum", "rarely"],
    ["outcome", "OWT-kum", "result"],
    ["coffee", "KOF-ee", "brewed drink"],
    ["toffee", "TOF-ee", "sweet candy"],
    ["water", "WAH-ter", "drinking liquid"],
    ["daughter", "DAW-ter", "female child"],
    ["bright", "bryt", "full of light"],
    ["light", "lyt", "illumination"],
    ["right", "ryt", "correct"],
    ["night", "nyt", "evening dark"],
    ["thank", "thangk", "express gratitude"],
    ["speak", "speek", "talk"],
    ["week", "week", "seven days"],
  ],
  es: [
    ["hola", "OH-lah", "hello"],
    ["sola", "SOH-lah", "alone (fem.)"],
    ["cola", "KOH-lah", "tail / line"],
    ["bola", "BOH-lah", "ball"],
    ["ola", "OH-lah", "wave"],
    ["hora", "OH-rah", "hour / time"],
    ["ahora", "ah-OH-rah", "now"],
    ["loma", "LOH-mah", "hill"],
    ["toma", "TOH-mah", "take / drink"],
    ["como", "KOH-moh", "like / I eat"],
    ["plomo", "PLOH-moh", "lead"],
    ["asomo", "ah-SOH-moh", "glimpse"],
    ["están", "ehs-TAHN", "they are"],
    ["estás", "ehs-TAHS", "you are"],
    ["atrás", "ah-TRAHS", "behind / back"],
    ["detrás", "deh-TRAHS", "behind"],
    ["quizás", "kee-SAHS", "perhaps"],
    ["jamás", "hah-MAHS", "never"],
    ["además", "ah-deh-MAHS", "besides"],
    ["estoy", "ehs-TOY", "I am"],
    ["soy", "soy", "I am"],
    ["voy", "voy", "I go"],
    ["doy", "doy", "I give"],
    ["buenos", "BWEH-nohs", "good (pl.)"],
    ["días", "DEE-ahs", "days"],
    ["tías", "TEE-ahs", "aunts"],
    ["frías", "FREE-ahs", "cold (fem. pl.)"],
    ["nombre", "NOHM-breh", "name"],
    ["hombre", "OHM-breh", "man"],
    ["hombro", "OHM-broh", "shoulder"],
    ["café", "kah-FEH", "coffee"],
    ["favor", "fah-VOR", "favor"],
    ["sabor", "sah-VOR", "flavor"],
    ["calor", "kah-LOR", "heat"],
    ["color", "koh-LOR", "color"],
    ["dolor", "doh-LOR", "pain"],
    ["gracias", "GRAH-syahs", "thank you"],
    ["gracia", "GRAH-syah", "grace"],
    ["casa", "KAH-sah", "house"],
    ["pasa", "PAH-sah", "passes"],
    ["taza", "TAH-sah", "cup"],
    ["mesa", "MEH-sah", "table"],
    ["agua", "AH-gwah", "water"],
    ["mañana", "mah-NYAH-nah", "morning / tomorrow"],
    ["ventana", "ven-TAH-nah", "window"],
    ["semana", "seh-MAH-nah", "week"],
    ["hermana", "er-MAH-nah", "sister"],
    ["puerta", "PWEHR-tah", "door"],
    ["cuenta", "KWEHN-tah", "bill / count"],
    ["noche", "NOH-cheh", "night"],
    ["coche", "KOH-cheh", "car"],
  ],
  fr: [
    ["toujours", "too-ZHOOR", "always"],
    ["retour", "ruh-TOOR", "return"],
    ["autour", "oh-TOOR", "around"],
    ["jour", "zhoor", "day"],
    ["amour", "ah-MOOR", "love"],
    ["salut", "sah-LYOO", "hi / bye"],
    ["merci", "mehr-SEE", "thank you"],
    ["ici", "ee-SEE", "here"],
    ["aussi", "oh-SEE", "also"],
    ["ainsi", "an-SEE", "thus"],
    ["matin", "mah-TAN", "morning"],
    ["pain", "pan", "bread"],
    ["vin", "van", "wine"],
    ["train", "tran", "train"],
    ["main", "man", "hand"],
    ["comment", "koh-MAHN", "how"],
    ["moment", "moh-MAHN", "moment"],
    ["vraiment", "vreh-MAHN", "really"],
    ["souvent", "soo-VAHN", "often"],
    ["content", "kohn-TAHN", "happy"],
    ["heureux", "uh-RUH", "happy"],
    ["délicieux", "day-lee-SYUH", "delicious"],
    ["curieux", "kyoo-RYUH", "curious"],
    ["sérieux", "say-RYUH", "serious"],
    ["mieux", "myuh", "better"],
    ["vieux", "vyuh", "old"],
    ["très", "treh", "very"],
    ["près", "preh", "near"],
    ["après", "ah-PREH", "after"],
    ["français", "frahn-SEH", "French"],
    ["rencontrer", "rahn-kohn-TRAY", "to meet"],
    ["entrer", "ahn-TRAY", "to enter"],
    ["montrer", "mohn-TRAY", "to show"],
    ["parler", "par-LAY", "to speak"],
    ["aller", "ah-LAY", "to go"],
    ["café", "kah-FAY", "coffee"],
    ["plaît", "pleh", "pleases"],
    ["fait", "feh", "done / made"],
    ["lait", "leh", "milk"],
    ["vrai", "vreh", "true"],
    ["station", "stah-SYOHN", "station"],
    ["addition", "ah-dee-SYOHN", "bill"],
    ["nation", "nah-SYOHN", "nation"],
    ["question", "kes-TYOHN", "question"],
  ],
  de: [
    ["morgen", "MOR-gen", "morning / tomorrow"],
    ["sorgen", "ZOR-gen", "to care / worry"],
    ["borgen", "BOR-gen", "to borrow"],
    ["heute", "HOY-teh", "today"],
    ["leute", "LOY-teh", "people"],
    ["beute", "BOY-teh", "booty / prey"],
    ["freude", "FROY-deh", "joy"],
    ["neue", "NOY-eh", "new"],
    ["guten", "GOO-ten", "good"],
    ["minuten", "mee-NOO-ten", "minutes"],
    ["bluten", "BLOO-ten", "to bleed / bloom"],
    ["tag", "tahk", "day"],
    ["mag", "mahk", "like"],
    ["sag", "zahk", "say"],
    ["frage", "FRAH-geh", "question"],
    ["bitte", "BIH-teh", "please"],
    ["mitte", "MIH-teh", "middle"],
    ["sitte", "ZIH-teh", "custom"],
    ["schritte", "SHRIH-teh", "steps"],
    ["kaffee", "KAH-fay", "coffee"],
    ["tee", "tay", "tea"],
    ["see", "zay", "lake / sea"],
    ["schnee", "shnay", "snow"],
    ["wasser", "VAH-ser", "water"],
    ["besser", "BEH-ser", "better"],
    ["messer", "MEH-ser", "knife"],
    ["sprechen", "SHPREH-khen", "to speak"],
    ["brechen", "BREH-khen", "to break"],
    ["lachen", "LAH-khen", "to laugh"],
    ["machen", "MAH-khen", "to make"],
    ["gehen", "GAY-en", "to go"],
    ["stehen", "SHTAY-en", "to stand"],
    ["sehen", "ZAY-en", "to see"],
    ["danke", "DAHN-keh", "thank you"],
    ["name", "NAH-meh", "name"],
    ["dame", "DAH-meh", "lady"],
  ],
  it: [
    ["ciao", "chow", "hello / bye"],
    ["mio", "mee-oh", "my"],
    ["buono", "bwoh-noh", "good"],
    ["suono", "swoh-noh", "sound"],
    ["giorno", "jor-noh", "day"],
    ["ritorno", "ree-tor-noh", "return"],
    ["intorno", "een-tor-noh", "around"],
    ["grazie", "grah-tsyeh", "thanks"],
    ["spazio", "spah-tsyoh", "space"],
    ["acqua", "ahk-wah", "water"],
    ["lingua", "leen-gwah", "language"],
    ["casa", "kah-zah", "house"],
    ["cosa", "koh-zah", "thing"],
    ["rosa", "roh-zah", "rose"],
    ["bene", "beh-neh", "well"],
    ["cena", "cheh-nah", "dinner"],
  ],
  ja: [
    ["おはよう", "ohayou", "good morning"],
    ["ありがとう", "arigatou", "thank you"],
    ["さようなら", "sayounara", "goodbye"],
    ["こんにちは", "konnichiwa", "hello"],
    ["こんばんは", "konbanwa", "good evening"],
    ["おねがい", "onegai", "please"],
    ["なまえ", "namae", "name"],
    ["まえ", "mae", "front / before"],
    ["きょう", "kyou", "today"],
    ["きのう", "kinou", "yesterday"],
    ["みず", "mizu", "water"],
    ["ちず", "chizu", "map"],
  ],
};

function stripAccents(str = "") {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractFocusWords(text = "", language = "en") {
  const lang = String(language || "en").split("-")[0].toLowerCase().trim();
  if (lang === "hi") {
    return generateDeterministicHindiSimilarWords(text, null, 6).available_focus_words || [];
  }

  let cleaned = String(text || "").normalize("NFC");
  cleaned = cleaned.replace(/[¿¡?!,.;:()"“”«»—-]/g, " ");
  if (lang === "fr" || lang === "it") {
    cleaned = cleaned.replace(/\b(?:c|l|d|j|qu|s|n|m|t)['’]/gi, "");
  }

  const tokens = cleaned.split(/\s+/).map((t) => t.replace(/^['’]+|['’]+$/g, "")).filter(Boolean);
  const stops = STOP_WORDS[lang] || new Set();
  const seen = new Set();
  const list = [];

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (tok.length < 2 || seen.has(low)) continue;
    seen.add(low);
    list.push(tok);
  }

  const content = list.filter((w) => !stops.has(w.toLowerCase()));
  return content.length > 0 ? content : list;
}

function normalizePhoneticForm(word = "", language = "en") {
  let w = stripAccents(String(word || "").normalize("NFC").toLowerCase());
  if (language === "en") {
    // Normalize common English vowel-rhyme spellings (e.g. hello ~ below/yellow/flow, day ~ weigh)
    w = w.replace(/llow$/g, "lo").replace(/ow$/g, "o").replace(/ough$/g, "o");
  }
  return w;
}

function scorePhoneticMatch(target, candidate, language = "en") {
  const t = normalizePhoneticForm(target, language);
  const c = normalizePhoneticForm(candidate, language);

  let score = 0;
  let reason = "Similar vowel and consonant rhythm";

  for (const [len, pts] of [[4, 8.0], [3, 6.0], [2, 4.0]]) {
    if (t.length >= len && c.length >= len && t.slice(-len) === c.slice(-len)) {
      score += pts;
      const rawT = stripAccents(String(target || "").toLowerCase());
      const rawC = stripAccents(String(candidate || "").toLowerCase());
      reason =
        rawT.slice(-len) === rawC.slice(-len)
          ? `Rhyming ending '-${String(candidate || "").slice(-len)}'`
          : `Rhymes with '${target}'`;
      break;
    }
  }

  if (t.length >= 2 && c.length >= 2 && t.slice(0, 2) === c.slice(0, 2)) {
    score += 2.5;
    if (!reason.startsWith("Rhyming")) {
      reason = `Shared opening sound '${c.slice(0, 2)}-'`;
    }
  } else if (t[0] && t[0] === c[0]) {
    score += 1.2;
  }

  const tVowels = new Set((t.match(/[aeiouy]/g) || []));
  const cVowels = new Set((c.match(/[aeiouy]/g) || []));
  for (const v of tVowels) {
    if (cVowels.has(v)) score += 1.1;
  }

  const tCons = new Set((t.match(/[bcdfghjklmnpqrstvwxz]/g) || []));
  const cCons = new Set((c.match(/[bcdfghjklmnpqrstvwxz]/g) || []));
  for (const ch of tCons) {
    if (cCons.has(ch)) score += 0.9;
  }

  score -= Math.min(2.5, Math.abs(t.length - c.length) * 0.35);
  return { score, reason };
}

function generateDeterministicSimilarWords(targetText = "", language = "en", focusWord = null, count = 6) {
  const lang = String(language || "en").split("-")[0].toLowerCase().trim();
  if (lang === "hi") {
    const hiRes = generateDeterministicHindiSimilarWords(targetText, focusWord, count);
    return { language_name: "Hindi", ...hiRes };
  }

  const meta = LANG_META[lang] || { name: lang.toUpperCase(), bcp47: `${lang}-${lang.toUpperCase()}` };
  const candidates = extractFocusWords(targetText, lang);
  const bank = LEXICONS[lang] || LEXICONS.en;

  const rawFocus = String(focusWord || "").normalize("NFC").trim();
  const selectedFocus = rawFocus.length >= 2 ? rawFocus : (candidates[0] || bank[0][0]);
  const focusLow = selectedFocus.toLowerCase();

  const scored = bank
    .filter(([word]) => word.toLowerCase() !== focusLow)
    .map(([word, transliteration, meaning]) => {
      const { score, reason } = scorePhoneticMatch(selectedFocus, word, lang);
      return {
        score,
        word,
        transliteration,
        phonetic_reason: reason,
        meaning,
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    language: lang,
    language_name: meta.name,
    asr_lang: meta.bcp47,
    tts_lang: meta.bcp47,
    focus_word: selectedFocus,
    available_focus_words: candidates,
    similar_words: scored.slice(0, count).map(({ score, ...rest }) => rest),
    source: "lexicon-phonetic",
  };
}

module.exports = {
  LANG_META,
  extractFocusWords,
  generateDeterministicSimilarWords,
};
