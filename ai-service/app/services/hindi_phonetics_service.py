import json
import logging
import re
import unicodedata
from typing import Dict, List, Optional, Tuple

from google import genai
from google.genai import types

from app.core import config

logger = logging.getLogger(__name__)

_DEVANAGARI_WORD_RE = re.compile(r"^[\u0901-\u0963\u0966-\u097F]{2,}$")
_DEVANAGARI_TOKEN_RE = re.compile(r"[\u0901-\u0963\u0966-\u097F]+")

# Articulatory varga / place-of-articulation groups in Devanagari
_VARGA_GROUPS: Dict[str, str] = {}
for _group_name, _chars in {
    "velar": "कखगघङ",
    "palatal": "चछजझञश",
    "retroflex": "टठडढणषड़ढ़",
    "dental": "तथदधनस",
    "labial": "पफबभमव",
    "liquid": "यरल",
    "glottal": "ह",
}.items():
    for _ch in _chars:
        _VARGA_GROUPS[_ch] = _group_name

_CONSONANTS = set("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहड़ढ़")
_MATRAS_VOWELS = set("अआइईउऊऋएऐओऔािीुूृेैोौंःँ")
_ASPIRATED = set("खघछझठढथधफभहशषस")

# Curated dictionary of authentic, meaningful everyday Hindi words in Devanagari
# paired with clean transliteration and gloss for fallback & validation enrichment.
HINDI_PHONETIC_LEXICON: List[Tuple[str, str, str]] = [
    # Dental / Nasal / Greeting cadence (न, म, स, त, द, थ, ध)
    ("नमन", "naman", "bow / salutation"),
    ("नमक", "namak", "salt"),
    ("नमकीन", "namkeen", "savory snack"),
    ("ममता", "mamta", "affection"),
    ("सस्ता", "sasta", "inexpensive"),
    ("रास्ता", "raasta", "path / road"),
    ("बस्ता", "basta", "school bag"),
    ("हंसते", "hanste", "laughing"),
    ("बसते", "baste", "dwelling"),
    ("नाम", "naam", "name"),
    ("काम", "kaam", "work"),
    ("शाम", "shaam", "evening"),
    ("दाम", "daam", "price"),
    ("राम", "raam", "Ram"),
    ("आम", "aam", "mango"),
    ("जाम", "jaam", "jam / cup"),
    ("थाम", "thaam", "hold"),
    ("धाम", "dhaam", "abode"),
    # Dental / Aspirated minimal contrasts (त/थ, द/ध)
    ("ताला", "taala", "lock"),
    ("थाला", "thaala", "tray / basin"),
    ("थाली", "thaali", "plate"),
    ("ताली", "taali", "clap"),
    ("दान", "daan", "charity / gift"),
    ("धान", "dhaan", "paddy / rice crop"),
    ("दिन", "din", "day"),
    ("दिल", "dil", "heart"),
    ("तन", "tan", "body"),
    ("धन", "dhan", "wealth"),
    ("मन", "man", "mind"),
    ("वन", "van", "forest"),
    ("आना", "aana", "to come"),
    ("जाना", "jaana", "to go"),
    ("खाना", "khaana", "food / to eat"),
    ("गाना", "gaana", "song / to sing"),
    ("पाना", "paana", "to receive"),
    ("दाना", "daana", "grain"),
    # Velar / Aspirated contrasts (क/ख, ग/घ)
    ("कल", "kal", "tomorrow / yesterday"),
    ("खल", "khal", "wicked / mortar"),
    ("कलम", "kalam", "pen"),
    ("कमल", "kamal", "lotus"),
    ("कदम", "kadam", "step"),
    ("गरम", "garam", "warm / hot"),
    ("नरम", "naram", "soft"),
    ("धरम", "dharam", "duty / righteousness"),
    ("घर", "ghar", "home"),
    ("घड़ा", "ghada", "clay pot"),
    ("खरा", "khara", "pure / genuine"),
    ("खरी", "khari", "straightforward"),
    ("खुश", "khush", "happy"),
    ("खुशी", "khushi", "happiness"),
    ("सुखी", "sukhi", "content / happy"),
    ("दुखी", "dukhi", "sad"),
    ("मुखी", "mukhi", "facing"),
    ("किताब", "kitaab", "book"),
    ("हिसाब", "hisaab", "calculation"),
    ("गुलाब", "gulaab", "rose"),
    ("जवाब", "jawaab", "answer"),
    ("कैसे", "kaise", "how"),
    ("जैसे", "jaise", "like / as"),
    ("वैसे", "waise", "like that"),
    ("ऐसे", "aise", "like this"),
    ("पैसे", "paise", "money / coins"),
    # Palatal / Affricate / Sibilant (च, छ, ज, झ, श, स)
    ("चाय", "chaay", "tea"),
    ("राय", "raay", "opinion"),
    ("गाय", "gaay", "cow"),
    ("पाय", "paay", "foot / base"),
    ("छत", "chhat", "roof"),
    ("चल", "chal", "walk / move"),
    ("छल", "chhal", "trick"),
    ("जल", "jal", "water"),
    ("फल", "phal", "fruit"),
    ("बल", "bal", "strength"),
    ("पल", "pal", "moment"),
    ("शहर", "shahar", "city"),
    ("सहर", "sahar", "dawn"),
    ("नहर", "nahar", "canal"),
    ("लहर", "lahar", "wave"),
    ("शेर", "sher", "lion"),
    ("सेर", "ser", "unit / weight"),
    ("सवेरा", "savera", "morning"),
    ("मेरा", "mera", "my / mine"),
    ("तेरा", "tera", "your / yours"),
    ("घेरा", "ghera", "circle"),
    ("डेरा", "dera", "camp / dwelling"),
    # Labial & vowel variations (प, फ, ब, भ, म, र, ल)
    ("पानी", "paani", "water"),
    ("रानी", "raani", "queen"),
    ("कहानी", "kahaani", "story"),
    ("नानी", "naani", "maternal grandmother"),
    ("दानी", "daani", "generous giver"),
    ("फूल", "phool", "flower"),
    ("धूल", "dhool", "dust"),
    ("भूल", "bhool", "mistake"),
    ("मूल", "mool", "root / origin"),
    ("स्कूल", "school", "school"),
    ("राहुल", "rahul", "Rahul"),
    ("बाहर", "baahar", "outside"),
    ("आदर", "aadar", "respect"),
    ("चादर", "chaadar", "sheet"),
    ("अदरक", "adrak", "ginger"),
    ("सड़क", "sadak", "road"),
    ("धड़क", "dhadak", "heartbeat"),
    ("चमक", "chamak", "shine"),
    ("झलक", "jhalak", "glimpse"),
    ("पलक", "palak", "eyelid"),
    ("मिलना", "milna", "to meet"),
    ("खिलना", "khilna", "to bloom"),
    ("हिलना", "hilna", "to move"),
    ("सिलना", "silna", "to sew"),
    ("मिलकर", "milkar", "together"),
    ("चलकर", "chalkar", "by walking"),
    ("हंसकर", "hanskar", "smilingly"),
    ("बोलकर", "bolkar", "by speaking"),
    ("बहुत", "bahut", "very / much"),
    ("चाहत", "chaahat", "desire"),
    ("राहत", "raahat", "relief"),
    ("आहत", "aahat", "hurt"),
    ("आज", "aaj", "today"),
    ("राज", "raaj", "rule / secret"),
    ("ताज", "taaj", "crown"),
    ("काज", "kaaj", "work / deed"),
    ("साज", "saaj", "ornament / instrument"),
    ("आवाज", "aawaaz", "voice / sound"),
    ("अंदाज", "andaaz", "style"),
    ("प्यार", "pyaar", "love"),
    ("यार", "yaar", "friend"),
    ("चार", "chaar", "four"),
    ("तार", "taar", "wire / string"),
    ("हार", "haar", "necklace / defeat"),
    ("बार", "baar", "turn / time"),
]

_STOP_HINDI_TOKENS = {"है", "हैं", "हूँ", "हो", "और", "एक", "में", "से", "को", "का", "की", "के", "पर", "तो"}


def extract_hindi_words(text: str) -> List[str]:
    """Extracts unique, valid Devanagari words >= 2 characters from a Hindi phrase."""
    nfc = unicodedata.normalize("NFC", text or "")
    tokens = _DEVANAGARI_TOKEN_RE.findall(nfc)
    result = []
    seen = set()
    for tok in tokens:
        if len(tok) < 2 or tok in seen:
            continue
        seen.add(tok)
        result.append(tok)
    # Prioritize content words ahead of short auxiliary particles
    content = [w for w in result if w not in _STOP_HINDI_TOKENS]
    return content if content else result


def _phonetic_features(word: str) -> Dict[str, object]:
    consonants = [ch for ch in word if ch in _CONSONANTS]
    matras = [ch for ch in word if ch in _MATRAS_VOWELS]
    vargas = [_VARGA_GROUPS[c] for c in consonants if c in _VARGA_GROUPS]
    has_aspirated = any(c in _ASPIRATED for c in consonants)
    return {
        "consonants": consonants,
        "matras": matras,
        "vargas": vargas,
        "has_aspirated": has_aspirated,
        "first_consonant": consonants[0] if consonants else word[:1],
        "last_consonant": consonants[-1] if consonants else word[-1:],
        "ending_2": word[-2:] if len(word) >= 2 else word,
        "length": len(word),
    }


def _score_phonetic_similarity(target: str, candidate: str) -> Tuple[float, str]:
    f1 = _phonetic_features(target)
    f2 = _phonetic_features(candidate)

    c1, c2 = set(f1["consonants"]), set(f2["consonants"])
    m1, m2 = set(f1["matras"]), set(f2["matras"])
    v1, v2 = set(f1["vargas"]), set(f2["vargas"])

    shared_cons = c1 & c2
    shared_matras = m1 & m2
    shared_vargas = v1 & v2

    score = 0.0
    reasons = []

    if shared_cons:
        score += len(shared_cons) * 3.0
        reasons.append(f"Shared consonant /{', '.join(sorted(shared_cons)[:2])}/")

    if f1["ending_2"] == f2["ending_2"] and len(f1["ending_2"]) >= 2:
        score += 4.5
        reasons.append(f"Rhyming ending '-{f1['ending_2']}'")
    elif f1["last_consonant"] == f2["last_consonant"]:
        score += 2.0

    if f1["first_consonant"] == f2["first_consonant"]:
        score += 2.2
    elif (
        f1["first_consonant"] in _VARGA_GROUPS
        and _VARGA_GROUPS.get(f1["first_consonant"]) == _VARGA_GROUPS.get(f2["first_consonant"])
    ):
        score += 2.6
        reasons.append(f"Articulatory contrast ({f1['first_consonant']} vs {f2['first_consonant']})")

    if shared_matras:
        score += len(shared_matras) * 2.0
        reasons.append("Similar vowel matra pattern")

    if shared_vargas and not reasons:
        score += len(shared_vargas) * 1.4
        reasons.append(f"Matching {sorted(shared_vargas)[0]} articulation")

    if f1["has_aspirated"] and f2["has_aspirated"]:
        score += 1.0

    len_diff = abs(f1["length"] - f2["length"])
    score -= min(2.5, len_diff * 0.45)

    reason_text = reasons[0] if reasons else "Similar Hindi syllable & consonant rhythm"
    return score, reason_text


def _deterministic_similar_hindi_words(focus_word: str, count: int = 6) -> List[Dict[str, str]]:
    clean_focus = unicodedata.normalize("NFC", (focus_word or "").strip())
    scored = []
    for word, translit, meaning in HINDI_PHONETIC_LEXICON:
        word_nfc = unicodedata.normalize("NFC", word)
        if word_nfc == clean_focus:
            continue
        sim_score, reason = _score_phonetic_similarity(clean_focus, word_nfc)
        scored.append(
            {
                "score": sim_score,
                "word": word_nfc,
                "transliteration": translit,
                "phonetic_reason": reason,
                "meaning": meaning,
            }
        )

    scored.sort(key=lambda item: (-item["score"], abs(len(item["word"]) - len(clean_focus))))
    results = []
    for item in scored[:count]:
        results.append(
            {
                "word": item["word"],
                "transliteration": item["transliteration"],
                "phonetic_reason": item["phonetic_reason"],
                "meaning": item["meaning"],
            }
        )
    return results


def _generate_with_gemini(focus_word: str, count: int = 6) -> List[Dict[str, str]]:
    if not config.GEMINI_API_KEY:
        return []

    prompt = (
        f'Generate {count} valid, meaningful, everyday Hindi words written strictly in Devanagari script that are PHONETICALLY SIMILAR to the target Hindi word "{focus_word}".\n'
        "Rules:\n"
        "- Words MUST be based on phonetic similarity (shared consonants, aspirated/unaspirated pairs like क/ख, त/थ, द/ध, प/फ, च/छ, स/श, or matching vowel matras and rhyming endings) — NOT synonyms or merely similar meaning.\n"
        "- Include helpful pronunciation variations (different matras, voiced/unvoiced or aspirated contrasts, rhyming pairs).\n"
        f'- NEVER include "{focus_word}" itself or duplicates, and NEVER invent meaningless words or use Latin letters inside "word".\n'
        "Return ONLY a JSON array of objects in this exact schema:\n"
        '[{"word": "<Devanagari word>", "transliteration": "<romanized>", "phonetic_reason": "<brief 4-7 word English explanation of shared sound/matra>", "meaning": "<short English meaning>"}]'
    )

    client = genai.Client(api_key=config.GEMINI_API_KEY)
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
            seen = {unicodedata.normalize("NFC", focus_word)}
            for entry in parsed:
                if not isinstance(entry, dict):
                    continue
                w = unicodedata.normalize("NFC", str(entry.get("word") or "").strip())
                if not _DEVANAGARI_WORD_RE.match(w) or w in seen:
                    continue
                seen.add(w)
                cleaned.append(
                    {
                        "word": w,
                        "transliteration": str(entry.get("transliteration") or "").strip(),
                        "phonetic_reason": str(
                            entry.get("phonetic_reason") or "Phonetically similar Hindi sound pattern"
                        ).strip(),
                        "meaning": str(entry.get("meaning") or "").strip(),
                    }
                )
                if len(cleaned) >= count:
                    break
            if len(cleaned) >= 3:
                return cleaned
        except Exception as e:
            logger.warning("Gemini Hindi similar-word generation failed (%s): %s", model_name, e)
            continue

    return []


def generate_hindi_similar_words(
    target_text: str, focus_word: Optional[str] = None, count: int = 6
) -> Dict[str, object]:
    """
    Dynamically generates a set of phonetically similar valid Devanagari Hindi words
    for any Hindi target phrase or word.
    """
    candidates = extract_hindi_words(target_text)
    selected_focus = unicodedata.normalize("NFC", (focus_word or "").strip())

    if not selected_focus or not _DEVANAGARI_TOKEN_RE.search(selected_focus):
        selected_focus = candidates[0] if candidates else "नमस्ते"
    else:
        matched = _DEVANAGARI_TOKEN_RE.findall(selected_focus)
        selected_focus = matched[0] if matched else (candidates[0] if candidates else "नमस्ते")

    words = _generate_with_gemini(selected_focus, count=count)
    source = "gemini-phonetic" if words else "lexicon-phonetic"

    if len(words) < count:
        fallback = _deterministic_similar_hindi_words(selected_focus, count=count * 2)
        seen = {selected_focus} | {w["word"] for w in words}
        for item in fallback:
            if item["word"] not in seen:
                seen.add(item["word"])
                words.append(item)
            if len(words) >= count:
                break

    return {
        "language": "hi",
        "asr_lang": "hi-IN",
        "tts_lang": "hi-IN",
        "focus_word": selected_focus,
        "available_focus_words": candidates,
        "similar_words": words[:count],
        "source": source,
    }
