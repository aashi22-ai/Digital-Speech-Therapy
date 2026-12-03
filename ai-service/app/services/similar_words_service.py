import json
import logging
import re
import unicodedata
from typing import Dict, List, Optional, Tuple

import pronouncing
from google import genai
from google.genai import types

from app.core import config
from app.services.hindi_phonetics_service import generate_hindi_similar_words

logger = logging.getLogger(__name__)

LANG_META: Dict[str, Tuple[str, str]] = {
    "en": ("English", "en-US"),
    "es": ("Spanish", "es-ES"),
    "fr": ("French", "fr-FR"),
    "de": ("German", "de-DE"),
    "hi": ("Hindi", "hi-IN"),
    "it": ("Italian", "it-IT"),
    "ja": ("Japanese", "ja-JP"),
}

STOP_WORDS: Dict[str, set] = {
    "en": {"i", "a", "an", "the", "to", "in", "on", "of", "is", "am", "are", "and", "or", "it", "my", "you", "we"},
    "es": {"el", "la", "los", "las", "un", "una", "y", "o", "de", "en", "a", "por", "es", "mi", "tu", "su", "te"},
    "fr": {"le", "la", "les", "un", "une", "et", "ou", "de", "du", "des", "à", "en", "est", "suis", "je", "tu", "il", "vous", "nous"},
    "de": {"der", "die", "das", "ein", "eine", "und", "oder", "in", "zu", "mit", "ist", "ich", "du", "sie", "es", "wir"},
    "it": {"il", "lo", "la", "i", "gli", "le", "un", "una", "e", "o", "di", "a", "in", "è", "io", "tu", "mi"},
    "ja": {"の", "に", "は", "を", "が", "と", "で", "て"},
}

# Curated everyday words per non-Hindi language for fast, valid phonetic/rhyming matching fallback
LEXICONS: Dict[str, List[Tuple[str, str, str]]] = {
    "en": [
        ("hello", "heh-LOH", "greeting"),
        ("below", "bih-LOH", "underneath"),
        ("fellow", "FEL-oh", "companion"),
        ("yellow", "YEL-oh", "color yellow"),
        ("mellow", "MEL-oh", "smooth and gentle"),
        ("pillow", "PIL-oh", "head cushion"),
        ("follow", "FOL-oh", "go after"),
        ("now", "now", "at this time"),
        ("how", "how", "in what way"),
        ("wow", "wow", "exclamation"),
        ("allow", "uh-LOW", "permit"),
        ("show", "shoh", "display"),
        ("know", "noh", "be aware"),
        ("flow", "floh", "smooth movement"),
        ("glow", "gloh", "soft light"),
        ("grow", "groh", "increase"),
        ("slow", "sloh", "not fast"),
        ("going", "GOH-ing", "moving"),
        ("doing", "DOO-ing", "performing"),
        ("flowing", "FLOH-ing", "moving smoothly"),
        ("showing", "SHOH-ing", "displaying"),
        ("growing", "GROH-ing", "increasing"),
        ("knowing", "NOH-ing", "understanding"),
        ("today", "tuh-DAY", "this day"),
        ("away", "uh-WAY", "at a distance"),
        ("stay", "stay", "remain"),
        ("say", "say", "speak"),
        ("may", "may", "might / month"),
        ("way", "way", "path"),
        ("day", "day", "24 hours"),
        ("play", "play", "have fun"),
        ("display", "dis-PLAY", "show"),
        ("holiday", "HOL-ih-day", "vacation day"),
        ("morning", "MOR-ning", "early day"),
        ("warning", "WOR-ning", "caution"),
        ("calling", "KAW-ling", "phoning"),
        ("falling", "FAW-ling", "dropping"),
        ("please", "pleez", "polite request"),
        ("breeze", "breez", "gentle wind"),
        ("cheese", "cheez", "dairy food"),
        ("trees", "treez", "plural of tree"),
        ("three", "three", "number 3"),
        ("free", "free", "without cost"),
        ("tree", "tree", "tall plant"),
        ("agree", "uh-GREE", "share a view"),
        ("name", "naym", "what someone is called"),
        ("same", "saym", "identical"),
        ("game", "gaym", "activity"),
        ("frame", "fraym", "border"),
        ("time", "tym", "clock measure"),
        ("rhyme", "rym", "matching ending sound"),
        ("house", "HOWSS", "home building"),
        ("mouse", "MOWSS", "small rodent"),
        ("welcome", "WEL-kum", "greet warmly"),
        ("seldom", "SEL-dum", "rarely"),
        ("outcome", "OWT-kum", "result"),
        ("coffee", "KOF-ee", "brewed drink"),
        ("toffee", "TOF-ee", "sweet candy"),
        ("water", "WAH-ter", "drinking liquid"),
        ("daughter", "DAW-ter", "female child"),
        ("bright", "bryt", "full of light"),
        ("light", "lyt", "illumination"),
        ("right", "ryt", "correct"),
        ("night", "nyt", "evening dark"),
        ("thank", "thangk", "express gratitude"),
        ("bank", "bangk", "financial place / shore"),
        ("speak", "speek", "talk"),
        ("week", "week", "seven days"),
    ],
    "es": [
        ("hola", "OH-lah", "hello"),
        ("sola", "SOH-lah", "alone (fem.)"),
        ("cola", "KOH-lah", "tail / line"),
        ("bola", "BOH-lah", "ball"),
        ("ola", "OH-lah", "wave"),
        ("hora", "OH-rah", "hour / time"),
        ("ahora", "ah-OH-rah", "now"),
        ("loma", "LOH-mah", "hill"),
        ("toma", "TOH-mah", "take / drink"),
        ("como", "KOH-moh", "like / I eat"),
        ("plomo", "PLOH-moh", "lead"),
        ("asomo", "ah-SOH-moh", "glimpse"),
        ("están", "ehs-TAHN", "they are"),
        ("estás", "ehs-TAHS", "you are"),
        ("atrás", "ah-TRAHS", "behind / back"),
        ("detrás", "deh-TRAHS", "behind"),
        ("quizás", "kee-SAHS", "perhaps"),
        ("jamás", "hah-MAHS", "never"),
        ("además", "ah-deh-MAHS", "besides"),
        ("estoy", "ehs-TOY", "I am"),
        ("soy", "soy", "I am"),
        ("voy", "voy", "I go"),
        ("doy", "doy", "I give"),
        ("muy", "mwee", "very"),
        ("buenos", "BWEH-nohs", "good (pl.)"),
        ("días", "DEE-ahs", "days"),
        ("tías", "TEE-ahs", "aunts"),
        ("frías", "FREE-ahs", "cold (fem. pl.)"),
        ("vías", "VEE-ahs", "tracks / ways"),
        ("nombre", "NOHM-breh", "name"),
        ("hombre", "OHM-breh", "man"),
        ("hombro", "OHM-broh", "shoulder"),
        ("café", "kah-FEH", "coffee"),
        ("té", "teh", "tea"),
        ("por", "por", "for / by"),
        ("favor", "fah-VOR", "favor"),
        ("sabor", "sah-VOR", "flavor"),
        ("calor", "kah-LOR", "heat"),
        ("color", "koh-LOR", "color"),
        ("dolor", "doh-LOR", "pain"),
        ("gracias", "GRAH-syahs", "thank you"),
        ("gracia", "GRAH-syah", "grace"),
        ("casa", "KAH-sah", "house"),
        ("pasa", "PAH-sah", "passes"),
        ("taza", "TAH-sah", "cup"),
        ("mesa", "MEH-sah", "table"),
        ("agua", "AH-gwah", "water"),
        ("mañana", "mah-NYAH-nah", "morning / tomorrow"),
        ("ventana", "ven-TAH-nah", "window"),
        ("semana", "seh-MAH-nah", "week"),
        ("hermana", "er-MAH-nah", "sister"),
        ("cerca", "SEHR-kah", "near"),
        ("puerta", "PWEHR-tah", "door"),
        ("cuenta", "KWEHN-tah", "bill / count"),
        ("tarde", "TAR-deh", "afternoon / late"),
        ("noche", "NOH-cheh", "night"),
        ("coche", "KOH-cheh", "car"),
    ],
    "fr": [
        ("toujours", "too-ZHOOR", "always"),
        ("retour", "ruh-TOOR", "return"),
        ("autour", "oh-TOOR", "around"),
        ("jour", "zhoor", "day"),
        ("amour", "ah-MOOR", "love"),
        ("salut", "sah-LYOO", "hi / bye"),
        ("merci", "mehr-SEE", "thank you"),
        ("ici", "ee-SEE", "here"),
        ("aussi", "oh-SEE", "also"),
        ("ainsi", "an-SEE", "thus"),
        ("matin", "mah-TAN", "morning"),
        ("pain", "pan", "bread"),
        ("vin", "van", "wine"),
        ("train", "tran", "train"),
        ("main", "man", "hand"),
        ("comment", "koh-MAHN", "how"),
        ("moment", "moh-MAHN", "moment"),
        ("vraiment", "vreh-MAHN", "really"),
        ("souvent", "soo-VAHN", "often"),
        ("content", "kohn-TAHN", "happy"),
        ("heureux", "uh-RUH", "happy"),
        ("délicieux", "day-lee-SYUH", "delicious"),
        ("curieux", "kyoo-RYUH", "curious"),
        ("sérieux", "say-RYUH", "serious"),
        ("mieux", "myuh", "better"),
        ("vieux", "vyuh", "old"),
        ("très", "treh", "very"),
        ("près", "preh", "near"),
        ("après", "ah-PREH", "after"),
        ("français", "frahn-SEH", "French"),
        ("rencontrer", "rahn-kohn-TRAY", "to meet"),
        ("entrer", "ahn-TRAY", "to enter"),
        ("montrer", "mohn-TRAY", "to show"),
        ("parler", "par-LAY", "to speak"),
        ("aller", "ah-LAY", "to go"),
        ("café", "kah-FAY", "coffee"),
        ("s'il", "seel", "if"),
        ("plaît", "pleh", "pleases"),
        ("fait", "feh", "done / made"),
        ("lait", "leh", "milk"),
        ("vrai", "vreh", "true"),
        ("station", "stah-SYOHN", "station"),
        ("addition", "ah-dee-SYOHN", "bill"),
        ("nation", "nah-SYOHN", "nation"),
        ("question", "kes-TYOHN", "question"),
    ],
    "de": [
        ("morgen", "MOR-gen", "morning / tomorrow"),
        ("sorgen", "ZOR-gen", "to care / worry"),
        ("borgen", "BOR-gen", "to borrow"),
        ("heute", "HOY-teh", "today"),
        ("leute", "LOY-teh", "people"),
        ("beute", "BOY-teh", "booty / prey"),
        ("freude", "FROY-deh", "joy"),
        ("neue", "NOY-eh", "new"),
        ("guten", "GOO-ten", "good"),
        ("minuten", "mee-NOO-ten", "minutes"),
        ("bluten", "BLOO-ten", "to bloom / bleed"),
        ("tag", "tahk", "day"),
        ("mag", "mahk", "like"),
        ("sag", "zahk", "say"),
        ("frage", "FRAH-geh", "question"),
        ("bitte", "BIH-teh", "please"),
        ("mitte", "MIH-teh", "middle"),
        ("sitte", "ZIH-teh", "custom"),
        ("schritte", "SHRIH-teh", "steps"),
        ("kaffee", "KAH-fay", "coffee"),
        ("tee", "tay", "tea"),
        ("see", "zay", "lake / sea"),
        ("schnee", "shnay", "snow"),
        ("wasser", "VAH-ser", "water"),
        ("besser", "BEH-ser", "better"),
        ("messer", "MEH-ser", "knife"),
        ("sprechen", "SHPREH-khen", "to speak"),
        ("brechen", "BREH-khen", "to break"),
        ("lachen", "LAH-khen", "to laugh"),
        ("machen", "MAH-khen", "to make"),
        ("gehen", "GAY-en", "to go"),
        ("stehen", "SHTAY-en", "to stand"),
        ("sehen", "ZAY-en", "to see"),
        ("danke", "DAHN-keh", "thank you"),
        ("schranke", "SHRAHN-keh", "barrier"),
        ("name", "NAH-meh", "name"),
        ("dame", "DAH-meh", "lady"),
    ],
    "it": [
        ("ciao", "chow", "hello / bye"),
        ("mio", "mee-oh", "my"),
        ("buono", "bwoh-noh", "good"),
        ("suono", "swoh-noh", "sound"),
        ("giorno", "jor-noh", "day"),
        ("ritorno", "ree-tor-noh", "return"),
        ("intorno", "een-tor-noh", "around"),
        ("grazie", "grah-tsyeh", "thanks"),
        ("spazio", "spah-tsyoh", "space"),
        ("acqua", "ahk-wah", "water"),
        ("lingua", "leen-gwah", "language"),
        ("casa", "kah-zah", "house"),
        ("cosa", "koh-zah", "thing"),
        ("rosa", "roh-zah", "rose"),
        ("bene", "beh-neh", "well"),
        ("cena", "cheh-nah", "dinner"),
    ],
    "ja": [
        ("おはよう", "ohayou", "good morning"),
        ("ありがとう", "arigatou", "thank you"),
        ("さようなら", "sayounara", "goodbye"),
        ("こんにちは", "konnichiwa", "hello"),
        ("こんばんは", "konbanwa", "good evening"),
        ("おねがい", "onegai", "please"),
        ("なまえ", "namae", "name"),
        ("まえ", "mae", "front / before"),
        ("きょう", "kyou", "today"),
        ("きのう", "kinou", "yesterday"),
        ("みず", "mizu", "water"),
        ("ちず", "chizu", "map"),
    ],
}

def _strip_accents(s: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn"
    )


def extract_focus_words(text: str, language: str = "en") -> List[str]:
    lang = (language or "en").lower().split("-")[0]
    if lang == "hi":
        from app.services.hindi_phonetics_service import extract_hindi_words

        return extract_hindi_words(text)

    nfc = unicodedata.normalize("NFC", text or "")
    cleaned = nfc
    for ch in ("¿", "¡", "?", "!", ",", ".", ";", ":", "(", ")", '"', "“", "”", "«", "»"):
        cleaned = cleaned.replace(ch, " ")
    if lang in ("fr", "it"):
        cleaned = re.sub(r"\b(?:c|l|d|j|qu|s|n|m|t)['’]", "", cleaned, flags=re.IGNORECASE)
    raw_tokens = re.findall(r"[^\s—-]+", cleaned)
    stops = STOP_WORDS.get(lang, set())

    result = []
    seen = set()
    for tok in raw_tokens:
        clean_tok = tok.strip("'’")
        low = clean_tok.lower()
        if len(clean_tok) < 2 or low in seen:
            continue
        seen.add(low)
        result.append(clean_tok)

    content = [w for w in result if w.lower() not in stops]
    return content if content else result


def _english_cmu_rhymes(focus_word: str, count: int = 6) -> List[Dict[str, str]]:
    clean = re.sub(r"[^a-z']", "", (focus_word or "").lower())
    if not clean:
        return []

    lex_map = {w.lower(): (translit, meaning) for w, translit, meaning in LEXICONS["en"]}
    rhymes = pronouncing.rhymes(clean)
    if not rhymes:
        return []

    # Prioritize common curated words that genuinely rhyme, then natural-length everyday words
    rhyme_candidates = [
        r for r in rhymes if r != clean and r.isalpha() and 3 <= len(r) <= 9 and any(v in r for v in "aeiouy")
    ]
    rhyme_candidates.sort(
        key=lambda r: (
            0 if r in lex_map else 1,
            0 if not r.startswith(("aa", "ae", "ai")) else 1,
            abs(len(r) - len(clean)),
            r,
        )
    )

    picked = []
    seen = {clean}
    for r in rhyme_candidates:
        if r in seen:
            continue
        seen.add(r)
        info = lex_map.get(r)
        picked.append(
            {
                "word": r,
                "transliteration": info[0] if info else "",
                "phonetic_reason": f"Rhymes with '{focus_word}'",
                "meaning": info[1] if info else "English rhyme",
            }
        )
        if len(picked) >= count:
            break
    return picked


def _suffix_phonetic_score(target: str, candidate: str) -> Tuple[float, str]:
    t = _strip_accents(unicodedata.normalize("NFC", target).lower())
    c = _strip_accents(unicodedata.normalize("NFC", candidate).lower())

    score = 0.0
    reason = "Similar vowel and consonant rhythm"

    for suffix_len, pts in ((4, 8.0), (3, 6.0), (2, 4.0)):
        if len(t) >= suffix_len and len(c) >= suffix_len and t[-suffix_len:] == c[-suffix_len:]:
            score += pts
            reason = f"Rhyming ending '-{c[-suffix_len:]}'"
            break

    if t[:2] == c[:2] and len(t) >= 2:
        score += 2.5
        if "Rhyming" not in reason:
            reason = f"Shared opening sound '{c[:2]}-'"
    elif t[:1] == c[:1]:
        score += 1.2

    t_vowels = set(re.findall(r"[aeiouyáéíóúüàèêîôùœäö]", t))
    c_vowels = set(re.findall(r"[aeiouyáéíóúüàèêîôùœäö]", c))
    shared_v = t_vowels & c_vowels
    score += len(shared_v) * 1.1

    t_cons = set(re.findall(r"[bcdfghjklmnpqrstvwxzçñß]", t))
    c_cons = set(re.findall(r"[bcdfghjklmnpqrstvwxzçñß]", c))
    score += len(t_cons & c_cons) * 0.9

    score -= min(2.5, abs(len(t) - len(c)) * 0.35)
    return score, reason


def _deterministic_similar_words(
    focus_word: str, language: str, count: int = 6
) -> List[Dict[str, str]]:
    lang = (language or "en").lower().split("-")[0]
    results: List[Dict[str, str]] = []
    seen = {focus_word.lower()}

    if lang == "en":
        for item in _english_cmu_rhymes(focus_word, count=count):
            if item["word"].lower() not in seen:
                seen.add(item["word"].lower())
                results.append(item)

    if len(results) < count:
        bank = LEXICONS.get(lang, LEXICONS["en"])
        scored = []
        for word, translit, meaning in bank:
            if word.lower() in seen:
                continue
            sc, reason = _suffix_phonetic_score(focus_word, word)
            scored.append((sc, word, translit, reason, meaning))

        scored.sort(key=lambda x: (-x[0], abs(len(x[1]) - len(focus_word))))
        for _, word, translit, reason, meaning in scored:
            if word.lower() in seen:
                continue
            seen.add(word.lower())
            results.append(
                {
                    "word": word,
                    "transliteration": translit,
                    "phonetic_reason": reason,
                    "meaning": meaning,
                }
            )
            if len(results) >= count:
                break

    return results[:count]


def _generate_with_gemini(
    focus_word: str, language: str, count: int = 6
) -> List[Dict[str, str]]:
    if not config.GEMINI_API_KEY:
        return []

    lang_name, _ = LANG_META.get(language, ("English", "en-US"))
    prompt = (
        f'Generate {count} valid, meaningful, everyday {lang_name} words that rhyme with or sound phonetically similar to "{focus_word}".\n'
        "Rules:\n"
        f"- Output strictly valid {lang_name} words in the native script/accents of {lang_name} (never invent fake words).\n"
        "- Focus on phonetic similarity (rhymes, shared endings, matching vowel sounds, or similar consonant clusters), NOT mere synonyms.\n"
        f'- NEVER include "{focus_word}" itself or duplicates.\n'
        "Return ONLY a JSON array of objects:\n"
        '[{"word": "<valid word>", "transliteration": "<phonetic cue>", "phonetic_reason": "<4-7 word explanation of rhyme or shared sound>", "meaning": "<short English meaning>"}]'
    )

    client = genai.Client(
        api_key=config.GEMINI_API_KEY,
        http_options=types.HttpOptions(timeout=8000),
    )
    for model_name in list(dict.fromkeys([config.GEMINI_MODEL, "gemini-3.1-flash-lite"])):
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    max_output_tokens=600,
                ),
            )
            raw = re.sub(
                r"^```(?:json)?|```$", "", (resp.text or "").strip(), flags=re.MULTILINE
            ).strip()
            parsed = json.loads(raw)
            if not isinstance(parsed, list):
                continue

            cleaned = []
            seen = {unicodedata.normalize("NFC", focus_word).lower()}
            for entry in parsed:
                if not isinstance(entry, dict):
                    continue
                w = unicodedata.normalize("NFC", str(entry.get("word") or "").strip())
                if len(w) < 2 or " " in w or any(ch.isdigit() for ch in w):
                    continue
                low = w.lower()
                if low in seen:
                    continue
                seen.add(low)
                cleaned.append(
                    {
                        "word": w,
                        "transliteration": str(entry.get("transliteration") or "").strip(),
                        "phonetic_reason": str(
                            entry.get("phonetic_reason")
                            or f"Phonetically similar {lang_name} word"
                        ).strip(),
                        "meaning": str(entry.get("meaning") or "").strip(),
                    }
                )
                if len(cleaned) >= count:
                    break
            if len(cleaned) >= 3:
                return cleaned
        except Exception as e:
            logger.warning("Gemini similar-word generation failed (%s): %s", model_name, e)
            continue

    return []


def generate_similar_words(
    target_text: str,
    language: str = "en",
    focus_word: Optional[str] = None,
    count: int = 6,
) -> Dict[str, object]:
    lang = (language or "en").lower().split("-")[0].strip()
    if lang == "hi":
        return generate_hindi_similar_words(target_text, focus_word=focus_word, count=count)

    lang_name, bcp47 = LANG_META.get(lang, (lang.upper(), f"{lang}-{lang.upper()}"))
    candidates = extract_focus_words(target_text, lang)
    selected_focus = unicodedata.normalize("NFC", (focus_word or "").strip())
    if not selected_focus or len(selected_focus) < 2:
        selected_focus = candidates[0] if candidates else (LEXICONS.get(lang, [("hello",)])[0][0])

    words = _generate_with_gemini(selected_focus, lang, count=count)
    source = "gemini-phonetic" if words else "lexicon-phonetic"

    if len(words) < count:
        fallback = _deterministic_similar_words(selected_focus, lang, count=count * 2)
        seen = {selected_focus.lower()} | {w["word"].lower() for w in words}
        for item in fallback:
            if item["word"].lower() not in seen:
                seen.add(item["word"].lower())
                words.append(item)
            if len(words) >= count:
                break

    return {
        "language": lang,
        "language_name": lang_name,
        "asr_lang": bcp47,
        "tts_lang": bcp47,
        "focus_word": selected_focus,
        "available_focus_words": candidates,
        "similar_words": words[:count],
        "source": source,
    }
