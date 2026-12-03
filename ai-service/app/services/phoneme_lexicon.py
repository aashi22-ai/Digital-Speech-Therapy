import functools
import re
from typing import Dict, List, Optional, Tuple

import cmudict
import pronouncing

SUPPORTED_LANGUAGES = {
    "en": "full",
    "es": "phonetic-rules",
    "fr": "phonetic-rules",
    "de": "phonetic-rules",
    "hi": "phonetic-rules",
}

ARPA_TO_IPA: Dict[str, str] = {
    "AA": "ɑː",
    "AE": "æ",
    "AH": "ʌ",
    "AH0": "ə",
    "AO": "ɔː",
    "AW": "aʊ",
    "AY": "aɪ",
    "B": "b",
    "CH": "tʃ",
    "D": "d",
    "DH": "ð",
    "EH": "ɛ",
    "ER": "ɜːr",
    "ER0": "ər",
    "EY": "eɪ",
    "F": "f",
    "G": "ɡ",
    "HH": "h",
    "IH": "ɪ",
    "IY": "iː",
    "JH": "dʒ",
    "K": "k",
    "L": "l",
    "M": "m",
    "N": "n",
    "NG": "ŋ",
    "OW": "oʊ",
    "OY": "ɔɪ",
    "P": "p",
    "R": "ɹ",
    "S": "s",
    "SH": "ʃ",
    "T": "t",
    "TH": "θ",
    "UH": "ʊ",
    "UW": "uː",
    "V": "v",
    "W": "w",
    "Y": "j",
    "Z": "z",
    "ZH": "ʒ",
}

# Articulatory features: (manner, place, voiced) used for phoneme alignment distance
PHONEME_FEATURES: Dict[str, Tuple[str, str, bool]] = {
    "θ": ("fricative", "dental", False),
    "ð": ("fricative", "dental", True),
    "t": ("stop", "alveolar", False),
    "d": ("stop", "alveolar", True),
    "s": ("fricative", "alveolar", False),
    "z": ("fricative", "alveolar", True),
    "ʃ": ("fricative", "postalveolar", False),
    "ʒ": ("fricative", "postalveolar", True),
    "tʃ": ("affricate", "postalveolar", False),
    "dʒ": ("affricate", "postalveolar", True),
    "f": ("fricative", "labiodental", False),
    "v": ("fricative", "labiodental", True),
    "w": ("approximant", "labiovelar", True),
    "p": ("stop", "bilabial", False),
    "b": ("stop", "bilabial", True),
    "k": ("stop", "velar", False),
    "ɡ": ("stop", "velar", True),
    "ɹ": ("approximant", "alveolar", True),
    "r": ("approximant", "alveolar", True),
    "l": ("lateral", "alveolar", True),
    "m": ("nasal", "bilabial", True),
    "n": ("nasal", "alveolar", True),
    "ŋ": ("nasal", "velar", True),
    "h": ("fricative", "glottal", False),
    "j": ("approximant", "palatal", True),
    "tʰ": ("stop", "dental", False),
    "dʰ": ("stop", "dental", True),
}

PHONEME_KNOWLEDGE: Dict[str, Dict[str, str]] = {
    "θ": {
        "sound_label": "TH (voiceless)",
        "friendly_name": "Voiceless TH sound",
        "tongue_placement": "Place the very tip of your tongue gently between your upper and lower front teeth.",
        "airflow": "Keep your voice off and blow a steady, soft stream of air over the tongue tip without stopping the breath.",
        "voicing": "Voiceless (vocal cords do not vibrate).",
        "practice_cue": "Avoid pressing the tongue hard behind the upper teeth, which creates a crisp /t/ instead of /θ/.",
    },
    "ð": {
        "sound_label": "TH (voiced)",
        "friendly_name": "Voiced TH sound",
        "tongue_placement": "Touch the tip of your tongue lightly against the bottom edge of your upper front teeth.",
        "airflow": "Release continuous gentle air while keeping your tongue relaxed.",
        "voicing": "Voiced (feel a light hum in your throat as air passes through).",
        "practice_cue": "Avoid closing the tongue firmly against the gum ridge, which turns /ð/ into /d/.",
    },
    "ɹ": {
        "sound_label": "R",
        "friendly_name": "English R sound",
        "tongue_placement": "Curl or bunch the middle-back of your tongue slightly upward without touching the roof of your mouth.",
        "airflow": "Keep the air flowing smoothly down the center of the tongue with softly rounded lips.",
        "voicing": "Voiced.",
        "practice_cue": "Keep the tongue tip floating free so it does not tap the ridge like /l/ or become solely lip movement like /w/.",
    },
    "l": {
        "sound_label": "L",
        "friendly_name": "Clear / Dark L sound",
        "tongue_placement": "Press the tip of your tongue cleanly against the bumpy ridge right behind your upper front teeth.",
        "airflow": "Let voiced air escape smoothly around the sides of your tongue.",
        "voicing": "Voiced.",
        "practice_cue": "Make sure the tongue tip makes light contact at the front ridge rather than curling backward.",
    },
    "ʃ": {
        "sound_label": "SH",
        "friendly_name": "SH sound",
        "tongue_placement": "Raise the blade of your tongue slightly back behind the tooth ridge and round your lips gently forward.",
        "airflow": "Push a wide, hush-like stream of air smoothly across the center of the tongue.",
        "voicing": "Voiceless.",
        "practice_cue": "Slightly widen the tongue channel and round the lips so it sounds soft like a hush rather than sharp like /s/.",
    },
    "s": {
        "sound_label": "S",
        "friendly_name": "Sharp S sound",
        "tongue_placement": "Place the tongue tip near (not touching) the upper gum ridge with teeth gently close together.",
        "airflow": "Direct a narrow, focused stream of air straight down the center groove of your tongue.",
        "voicing": "Voiceless.",
        "practice_cue": "Keep the tongue inside behind the teeth rather than slipping forward between them.",
    },
    "v": {
        "sound_label": "V",
        "friendly_name": "Labiodental V sound",
        "tongue_placement": "Rest your upper front teeth lightly on the soft inside edge of your lower lip.",
        "airflow": "Push voiced air gently between the top teeth and lower lip to feel a light tickle.",
        "voicing": "Voiced.",
        "practice_cue": "Keep both lips from rounding completely into a circle so /v/ stays distinct from /w/.",
    },
    "w": {
        "sound_label": "W",
        "friendly_name": "Rounded W sound",
        "tongue_placement": "Keep the tongue relaxed low in front and slightly raised at the back while rounding both lips into a small 'oo' shape.",
        "airflow": "Glide smoothly forward into the following vowel with continuous voice.",
        "voicing": "Voiced.",
        "practice_cue": "Keep top teeth off the bottom lip so /w/ flows smoothly without friction.",
    },
    "f": {
        "sound_label": "F",
        "friendly_name": "F sound",
        "tongue_placement": "Touch your upper front teeth lightly to your lower lip while keeping the tongue relaxed.",
        "airflow": "Blow unvoiced air steadily through the slight gap between teeth and lip.",
        "voicing": "Voiceless.",
        "practice_cue": "Release continuous airflow instead of pressing both lips shut like /p/.",
    },
    "z": {
        "sound_label": "Z",
        "friendly_name": "Voiced Z sound",
        "tongue_placement": "Position your tongue near the upper gum ridge just like /s/.",
        "airflow": "Send a steady stream of air across the tongue tip with gentle throat vibration.",
        "voicing": "Voiced.",
        "practice_cue": "Keep your vocal cords humming smoothly from start to finish.",
    },
    "tʃ": {
        "sound_label": "CH",
        "friendly_name": "CH sound",
        "tongue_placement": "Press the tongue blade briefly behind the upper ridge, then release forward with gently rounded lips.",
        "airflow": "Start with a quick stop followed immediately by a crisp burst of /ʃ/ air.",
        "voicing": "Voiceless.",
        "practice_cue": "Give a brief crisp release so it stays distinct from continuous /ʃ/.",
    },
    "dʒ": {
        "sound_label": "J / G",
        "friendly_name": "Voiced J sound",
        "tongue_placement": "Lift the tongue blade gently to the roof behind the upper ridge and round lips slightly.",
        "airflow": "Release the stop smoothly into voiced friction.",
        "voicing": "Voiced.",
        "practice_cue": "Engage vocal vibration right at release.",
    },
    "p": {
        "sound_label": "P",
        "friendly_name": "Aspirated P sound",
        "tongue_placement": "Press both lips gently together while leaving the tongue relaxed.",
        "airflow": "Build gentle air pressure behind the lips and release with a crisp puff.",
        "voicing": "Voiceless.",
        "practice_cue": "Use a crisp puff of breath rather than keeping voice turned on like /b/.",
    },
    "b": {
        "sound_label": "B",
        "friendly_name": "Voiced B sound",
        "tongue_placement": "Close both lips lightly together.",
        "airflow": "Release the lips cleanly while humming with your voice.",
        "voicing": "Voiced.",
        "practice_cue": "Turn on your voice softly right as the lips separate.",
    },
    "t": {
        "sound_label": "T",
        "friendly_name": "Crisp T sound",
        "tongue_placement": "Tap the tongue tip firmly against the bumpy ridge just behind your upper front teeth.",
        "airflow": "Release a clean, quick puff of air downward.",
        "voicing": "Voiceless.",
        "practice_cue": "Touch behind the upper teeth rather than between the teeth.",
    },
    "d": {
        "sound_label": "D",
        "friendly_name": "Voiced D sound",
        "tongue_placement": "Tap the tongue tip lightly on the gum ridge behind the upper front teeth.",
        "airflow": "Release cleanly with throat voicing active.",
        "voicing": "Voiced.",
        "practice_cue": "Keep contact firm on the ridge rather than touching the teeth edges.",
    },
    "k": {
        "sound_label": "K",
        "friendly_name": "Crisp K sound",
        "tongue_placement": "Raise the back of your tongue gently up against the soft palate at the back of your mouth.",
        "airflow": "Release a clean unvoiced puff of air forward.",
        "voicing": "Voiceless.",
        "practice_cue": "Make sure the tongue lifts at the back rather than staying flat.",
    },
    "ɡ": {
        "sound_label": "G",
        "friendly_name": "Hard G sound",
        "tongue_placement": "Lift the back of your tongue to meet the soft palate.",
        "airflow": "Release cleanly while keeping vocal cords vibrating.",
        "voicing": "Voiced.",
        "practice_cue": "Maintain gentle throat voicing right through the release.",
    },
    "ŋ": {
        "sound_label": "NG",
        "friendly_name": "Nasal NG sound",
        "tongue_placement": "Raise the back of your tongue up to seal gently against the soft palate while the tongue tip stays down.",
        "airflow": "Let the voiced sound hum softly through your nose without adding a hard 'g' click at the end.",
        "voicing": "Voiced.",
        "practice_cue": "Hold the back seal gently so air resonates smoothly through the nose.",
    },
}


def get_phoneme_info(phoneme: str) -> Dict[str, str]:
    if phoneme in PHONEME_KNOWLEDGE:
        return PHONEME_KNOWLEDGE[phoneme]
    return {
        "sound_label": phoneme.upper() if phoneme.isascii() else phoneme,
        "friendly_name": f"/{phoneme}/ sound",
        "tongue_placement": f"Position your tongue and lips steadily for the /{phoneme}/ target and hold your jaw relaxed.",
        "airflow": "Maintain smooth, even diaphragmatic breath while articulating the sound.",
        "voicing": "Keep articulation steady and clear.",
        "practice_cue": f"Slow down slightly before /{phoneme}/ so each phoneme is released cleanly.",
    }


def arpa_to_ipa(arpa_phone: str) -> str:
    if arpa_phone in ARPA_TO_IPA:
        return ARPA_TO_IPA[arpa_phone]
    base = re.sub(r"[012]$", "", arpa_phone)
    return ARPA_TO_IPA.get(base, base.lower())


def clean_word(word: str) -> str:
    return re.sub(r"^[^\w\u0900-\u097F]+|[^\w\u0900-\u097F]+$", "", (word or "").lower())


def _rule_based_english_g2p(word: str) -> List[str]:
    """
    Deterministic English Grapheme-to-Phoneme fallback for out-of-vocabulary or
    phonetically spelled observed words (e.g. 'tink', 'fink', 'dat', 'wery').
    """
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return []

    phonemes: List[str] = []
    i = 0
    n = len(w)

    while i < n:
        pair = w[i : i + 2]
        tri = w[i : i + 3]

        if tri == "tch":
            phonemes.append("tʃ")
            i += 3
            continue
        if tri == "igh":
            phonemes.append("aɪ")
            i += 3
            continue

        if pair == "th":
            phonemes.append("θ")
            i += 2
            continue
        if pair == "sh":
            phonemes.append("ʃ")
            i += 2
            continue
        if pair == "ch":
            phonemes.append("tʃ")
            i += 2
            continue
        if pair == "ng":
            phonemes.append("ŋ")
            i += 2
            continue
        if pair == "nk":
            phonemes.extend(["ŋ", "k"])
            i += 2
            continue
        if pair == "ph":
            phonemes.append("f")
            i += 2
            continue
        if pair == "wh":
            phonemes.append("w")
            i += 2
            continue
        if pair == "ee" or pair == "ea":
            phonemes.append("iː")
            i += 2
            continue
        if pair == "oo":
            phonemes.append("uː")
            i += 2
            continue
        if pair == "ou" or pair == "ow":
            phonemes.append("aʊ")
            i += 2
            continue
        if pair == "ai" or pair == "ay":
            phonemes.append("eɪ")
            i += 2
            continue
        if pair == "ck":
            phonemes.append("k")
            i += 2
            continue

        ch = w[i]
        # Silent trailing e
        if ch == "e" and i == n - 1 and len(phonemes) >= 2:
            i += 1
            continue

        single_map = {
            "a": "æ",
            "b": "b",
            "c": "s" if i + 1 < n and w[i + 1] in "eiy" else "k",
            "d": "d",
            "e": "ɛ",
            "f": "f",
            "g": "ɡ",
            "h": "h",
            "i": "ɪ",
            "j": "dʒ",
            "k": "k",
            "l": "l",
            "m": "m",
            "n": "n",
            "o": "ɑː",
            "p": "p",
            "q": "k",
            "r": "ɹ",
            "s": "s",
            "t": "t",
            "u": "ʌ",
            "v": "v",
            "w": "w",
            "x": "k",
            "y": "j" if i == 0 else "iː",
            "z": "z",
        }
        if ch in single_map:
            phonemes.append(single_map[ch])
        i += 1

    return phonemes


_HINDI_CHAR_TO_IPA = {
    "अ": "ə", "आ": "ɑː", "इ": "ɪ", "ई": "iː", "उ": "ʊ", "ऊ": "uː",
    "ए": "eː", "ऐ": "ɛː", "ओ": "oː", "औ": "ɔː",
    "ा": "ɑː", "ि": "ɪ", "ी": "iː", "ु": "ʊ", "ू": "uː",
    "े": "eː", "ै": "ɛː", "ो": "oː", "ौ": "ɔː",
    "क": "k", "ख": "kʰ", "ग": "ɡ", "घ": "ɡʰ", "ङ": "ŋ",
    "च": "tʃ", "छ": "tʃʰ", "ज": "dʒ", "झ": "dʒʰ",
    "ट": "ʈ", "ठ": "ʈʰ", "ड": "ɖ", "ढ": "ɖʰ", "ण": "ɳ",
    "त": "t̪", "थ": "tʰ", "द": "d̪", "ध": "dʰ", "न": "n",
    "प": "p", "फ": "pʰ", "ब": "b", "भ": "bʰ", "म": "m",
    "य": "j", "र": "r", "ल": "l", "व": "ʋ",
    "श": "ʃ", "ष": "ʂ", "स": "s", "ह": "h",
    "ं": "ŋ", "ँ": "̃",
}


def _multilang_rule_g2p(word: str, language: str) -> List[str]:
    w = clean_word(word)
    if not w:
        return []

    if language == "hi":
        return [_HINDI_CHAR_TO_IPA[c] for c in w if c in _HINDI_CHAR_TO_IPA]

    # Simple orthographic IPA rules for es, fr, de
    digraphs = {
        "es": {"ch": "tʃ", "ll": "j", "rr": "r", "qu": "k", "ñ": "ɲ"},
        "fr": {"ch": "ʃ", "ou": "u", "au": "o", "eau": "o", "gn": "ɲ", "ph": "f", "qu": "k"},
        "de": {"sch": "ʃ", "ch": "x", "ie": "iː", "ei": "aɪ", "eu": "ɔʏ", "äu": "ɔʏ"},
    }.get(language, {})

    phonemes: List[str] = []
    i = 0
    while i < len(w):
        matched = False
        for k, v in sorted(digraphs.items(), key=lambda item: -len(item[0])):
            if w.startswith(k, i):
                phonemes.append(v)
                i += len(k)
                matched = True
                break
        if matched:
            continue
        ch = w[i]
        if ch.isalpha():
            if ch == "r":
                phonemes.append("r")
            elif ch == "c":
                phonemes.append("k")
            elif ch == "j" and language == "es":
                phonemes.append("x")
            elif ch == "v" and language == "de":
                phonemes.append("f")
            elif ch == "w" and language == "de":
                phonemes.append("v")
            else:
                phonemes.append(ch)
        i += 1
    return phonemes


def get_word_phoneme_variants(word: str, language: str = "en") -> List[List[str]]:
    """
    Returns one or more valid IPA phoneme sequences for `word`.
    For English, backed by the 134,000-word CMU Pronouncing Dictionary + rule G2P fallback.
    """
    lang = (language or "en").lower().split("-")[0]
    cleaned = clean_word(word)
    if not cleaned:
        return []

    if lang == "en":
        ascii_word = re.sub(r"[^a-z']", "", cleaned)
        if not ascii_word:
            return []
        phones_list = pronouncing.phones_for_word(ascii_word)
        if not phones_list and ascii_word.endswith("'s"):
            base_phones = pronouncing.phones_for_word(ascii_word[:-2])
            phones_list = [f"{p} Z" for p in base_phones]

        if phones_list:
            variants: List[List[str]] = []
            for p_str in phones_list:
                ipa_seq = [arpa_to_ipa(tok) for tok in p_str.split()]
                if ipa_seq not in variants:
                    variants.append(ipa_seq)
            return variants

        fallback = _rule_based_english_g2p(ascii_word)
        return [fallback] if fallback else []

    if lang in SUPPORTED_LANGUAGES:
        seq = _multilang_rule_g2p(cleaned, lang)
        return [seq] if seq else []

    return []


def text_contains_phoneme(text: str, target_phoneme: str, language: str = "en") -> bool:
    for token in (text or "").split():
        variants = get_word_phoneme_variants(token, language)
        if any(target_phoneme in seq for seq in variants):
            return True
    return False


def phoneme_substitution_cost(p1: str, p2: str) -> float:
    """Lower cost when two phonemes share place, manner, or voicing (e.g. /θ/ vs /t/)."""
    if p1 == p2:
        return 0.0
    f1 = PHONEME_FEATURES.get(p1)
    f2 = PHONEME_FEATURES.get(p2)
    if not f1 or not f2:
        return 1.2
    matches = sum(1 for a, b in zip(f1, f2) if a == b)
    # Related pairs (like /θ/ & /t/ both voiceless or dental/alveolar) align gently as substitution
    return 1.0 - (matches * 0.15)


@functools.lru_cache(maxsize=1)
def _cached_english_ipa_index() -> List[Tuple[str, Tuple[str, ...]]]:
    """Pre-indexes common single-pronunciation English CMU words for minimal-pair & drill search."""
    entries = []
    raw_dict = cmudict.dict()
    for word, prons in raw_dict.items():
        if not word.isalpha() or len(word) < 2 or len(word) > 10 or not prons:
            continue
        ipa = tuple(arpa_to_ipa(tok) for tok in prons[0])
        entries.append((word, ipa))
    return entries


_BLOCKED_WORDS = {"ass", "shit", "fuck", "bitch", "damn", "hell", "crap", "nth", "thi", "xi", "esh", "arth"}
_PRIORITY_THERAPY_WORDS = {
    "three", "tree", "think", "thin", "tin", "thought", "taught", "thank", "tank", "thick", "tick",
    "thumb", "thirty", "thursday", "thunder", "theme", "team", "thread", "tread", "bath", "bat",
    "math", "mat", "path", "pat", "faith", "fate", "both", "boat", "teeth", "this", "that", "there",
    "they", "day", "then", "den", "those", "doze", "their", "dare", "breathe", "breed", "ship",
    "sip", "she", "see", "shoe", "sue", "shell", "sell", "shine", "sign", "shock", "sock", "wash",
    "vine", "wine", "vest", "west", "very", "wary", "veil", "whale", "verse", "worse", "right",
    "light", "rice", "lice", "read", "lead", "rain", "lane", "rock", "lock", "berry", "red", "led",
    "fan", "pan", "fast", "past", "feet", "peat", "fine", "pine", "zoo", "sue", "zip", "sip",
    "sing", "thing", "ring", "wing", "king", "song", "long", "chin", "shin", "cheap", "sheep",
    "chair", "share", "catch", "cat", "watch", "wash", "pig", "big", "pat", "bat", "pack", "back",
    "coat", "goat", "cold", "gold", "key", "tea", "cap", "gap",
}


def _is_clean_english_word(word: str) -> bool:
    if len(word) < 3 or len(word) > 9 or word in _BLOCKED_WORDS:
        return False
    # Must contain a standard English vowel letter to eliminate consonant acronyms like 'nth', 'brr'
    return any(ch in "aeiouy" for ch in word)


def _word_rank_key(word: str) -> Tuple[int, int, str]:
    is_priority = 0 if word in _PRIORITY_THERAPY_WORDS else 1
    len_penalty = abs(len(word) - 5)
    return (is_priority, len_penalty, word)


def find_words_with_phoneme(
    target_phoneme: str,
    limit: int = 20,
    exclude_words: Optional[List[str]] = None,
) -> List[Dict[str, object]]:
    exclude = {clean_word(w) for w in (exclude_words or [])}
    results = []
    candidates = [
        (word, ipa)
        for word, ipa in _cached_english_ipa_index()
        if word not in exclude and _is_clean_english_word(word) and target_phoneme in ipa and 2 <= len(ipa) <= 7
    ]
    for word, ipa in sorted(candidates, key=lambda x: _word_rank_key(x[0])):
        results.append({"word": word, "phonemes": list(ipa)})
        if len(results) >= limit:
            break
    return results


def find_minimal_pairs(
    target_phoneme: str,
    contrast_phoneme: Optional[str] = None,
    limit: int = 8,
) -> List[Dict[str, object]]:
    """
    Algorithmically discovers verified English minimal pairs differing ONLY by
    target_phoneme <-> contrast_phoneme (e.g. three /θ r iː/ vs tree /t r iː/).
    """
    if not contrast_phoneme or contrast_phoneme == target_phoneme:
        defaults = {"θ": "t", "ð": "d", "ɹ": "w", "l": "ɹ", "ʃ": "s", "v": "w", "f": "p", "z": "s"}
        contrast_phoneme = defaults.get(target_phoneme, "t")

    index = [(w, ipa) for w, ipa in _cached_english_ipa_index() if _is_clean_english_word(w)]
    ipa_to_word: Dict[Tuple[str, ...], str] = {}
    for word, ipa in sorted(index, key=lambda x: _word_rank_key(x[0])):
        if ipa not in ipa_to_word:
            ipa_to_word[ipa] = word

    pairs = []
    seen = set()

    target_candidates = [
        (w, ipa) for w, ipa in index if target_phoneme in ipa and 2 <= len(ipa) <= 6
    ]
    for word, ipa in sorted(target_candidates, key=lambda x: _word_rank_key(x[0])):
        for idx, ph in enumerate(ipa):
            if ph != target_phoneme:
                continue
            swapped = ipa[:idx] + (contrast_phoneme,) + ipa[idx + 1 :]
            contrast_word = ipa_to_word.get(swapped)
            if contrast_word and contrast_word != word:
                key = tuple(sorted([word, contrast_word]))
                if key in seen:
                    continue
                seen.add(key)
                pairs.append(
                    {
                        "target_word": word,
                        "contrast_word": contrast_word,
                        "target_phonemes": list(ipa),
                        "contrast_phonemes": list(swapped),
                    }
                )
                break
        if len(pairs) >= limit * 6:
            break

    # Prioritize pairs where both words are common everyday vocabulary
    pairs.sort(
        key=lambda p: (
            0 if (p["target_word"] in _PRIORITY_THERAPY_WORDS and p["contrast_word"] in _PRIORITY_THERAPY_WORDS) else 1,
            _word_rank_key(p["target_word"]),
        )
    )
    return pairs[:limit]
