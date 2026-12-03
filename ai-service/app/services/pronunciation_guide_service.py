import re
from typing import Dict, List, Optional

import cmudict
import pronouncing

from app.services.phoneme_lexicon import (
    PHONEME_KNOWLEDGE,
    SUPPORTED_LANGUAGES,
    _BLOCKED_WORDS,
    _PRIORITY_THERAPY_WORDS,
    _cached_english_ipa_index,
    _is_clean_english_word,
    _word_rank_key,
    arpa_to_ipa,
    clean_word,
    get_phoneme_info,
    get_word_phoneme_variants,
)

# Common phonological pitfall patterns keyed by phoneme / cluster
PHONEME_MISTAKE_MAP: Dict[str, str] = {
    "θ": "Replacing voiceless /θ/ with a hard /t/ (saying 'tree' instead of 'three') or with /f/ by touching the lower lip.",
    "ð": "Replacing voiced /ð/ with /d/ (saying 'dat' instead of 'that') by pressing the tongue behind the teeth instead of lightly between them.",
    "ɹ": "Allowing the tongue tip to touch the gum ridge like /l/ or rounding only the lips like /w/.",
    "l": "Dropping the tongue tip contact at the front ridge behind the teeth, especially at the end of a syllable.",
    "ʃ": "Narrowing the tongue too tightly and turning /ʃ/ into sharp /s/ (saying 'sip' instead of 'ship').",
    "s": "Letting the tongue tip slip forward between the teeth, creating a muffled /θ/-like hiss.",
    "v": "Rounding both lips without touching the upper teeth to the lower lip, causing /v/ to sound like /w/.",
    "w": "Touching upper teeth to the lower lip, turning smooth /w/ into /v/.",
    "p": "Dropping the puff of air on initial /p/, making it sound voiced like /b/.",
    "t": "Swallowing final /t/ stops or pronouncing dental /θ/ instead of crisp ridge contact.",
    "tʃ": "Dropping the initial tongue-stop release so /tʃ/ blends into soft /ʃ/.",
    "dʒ": "Omitting voicing on /dʒ/ so it sounds unvoiced like /tʃ/.",
    "ŋ": "Adding an extra hard /ɡ/ click after /ŋ/ or fronting it to /n/.",
    "iː": "Shortening tense /iː/ into lax /ɪ/ (for example, blending 'sheep' toward 'ship').",
    "ə": "Over-pronouncing an unstressed schwa /ə/ with full spelling-vowel stress instead of keeping it short and relaxed.",
}

# Valid two-consonant onset clusters in English (for clean phonetic syllabification)
ENGLISH_ONSETS = {
    ("p", "ɹ"), ("b", "ɹ"), ("t", "ɹ"), ("d", "ɹ"), ("k", "ɹ"), ("ɡ", "ɹ"), ("f", "ɹ"), ("θ", "ɹ"),
    ("p", "l"), ("b", "l"), ("k", "l"), ("ɡ", "l"), ("f", "l"), ("s", "l"),
    ("s", "p"), ("s", "t"), ("s", "k"), ("s", "m"), ("s", "n"), ("s", "w"),
    ("k", "w"), ("t", "w"), ("d", "w"),
}

VOWEL_ARPABET = {
    "AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW",
}


def _is_vowel_arpa(tok: str) -> bool:
    return re.sub(r"[012]$", "", tok) in VOWEL_ARPABET


def _syllabify_arpabet(arpa_tokens: List[str]) -> List[Dict[str, object]]:
    """
    Splits an ARPAbet phoneme sequence into clean phonetic syllables using
    vowel nuclei + English Maximum Onset Principle, preserving primary/secondary stress.
    """
    vowel_indices = [idx for idx, t in enumerate(arpa_tokens) if _is_vowel_arpa(t)]
    if not vowel_indices:
        ipa_all = [arpa_to_ipa(t) for t in arpa_tokens]
        return [{"ipa": "".join(ipa_all), "phonemes": ipa_all, "stress": 0}]

    syllable_slices: List[List[str]] = []
    prev_split = 0

    for v_pos_idx in range(len(vowel_indices) - 1):
        v1 = vowel_indices[v_pos_idx]
        v2 = vowel_indices[v_pos_idx + 1]
        inter_count = v2 - v1 - 1

        if inter_count == 0:
            split_idx = v2
        elif inter_count == 1:
            split_idx = v1 + 1
        else:
            # Check if last 2 consonants form a valid English onset
            c1 = arpa_to_ipa(arpa_tokens[v2 - 2])
            c2 = arpa_to_ipa(arpa_tokens[v2 - 1])
            if (c1, c2) in ENGLISH_ONSETS:
                split_idx = v2 - 2
            else:
                split_idx = v2 - 1

        syllable_slices.append(arpa_tokens[prev_split:split_idx])
        prev_split = split_idx

    syllable_slices.append(arpa_tokens[prev_split:])

    syllables: List[Dict[str, object]] = []
    for sl in syllable_slices:
        stress = 0
        for tok in sl:
            if tok.endswith("1"):
                stress = 1
                break
            if tok.endswith("2"):
                stress = 2
        ipa_phones = [arpa_to_ipa(tok) for tok in sl]
        prefix = "ˈ" if stress == 1 else ("ˌ" if stress == 2 else "")
        syllables.append(
            {
                "ipa": prefix + "".join(ipa_phones),
                "phonemes": ipa_phones,
                "stress": stress,
            }
        )
    return syllables


def _build_mistakes_for_word(ipa_list: List[str], word: str) -> List[str]:
    mistakes: List[str] = []
    # Check specific meaningful cluster notes first
    ipa_joined = " ".join(ipa_list)
    if "t s" in ipa_joined:
        mistakes.append(
            "In words with a /t s/ cluster (like 'pizza'), avoid dropping the /t/ stop or softening it into only /z/ or /s/."
        )
    if "s k" in ipa_joined or "s t" in ipa_joined or "s p" in ipa_joined:
        mistakes.append(
            "Avoid inserting an extra vowel before initial /s/ clusters (e.g., keeping 'schedule' free of an opening 'eh-')."
        )

    seen_p = set()
    for ph in ipa_list:
        if ph in seen_p:
            continue
        seen_p.add(ph)
        if ph in PHONEME_MISTAKE_MAP:
            mistakes.append(PHONEME_MISTAKE_MAP[ph])
        if len(mistakes) >= 4:
            break

    if not mistakes:
        mistakes.append(
            f"Keep each syllable in '{word}' evenly timed without dropping final consonants."
        )
    return mistakes


def lookup_word_guide(raw_word: str, language: str = "en") -> Dict[str, object]:
    """
    Looks up verified dictionary pronunciation data (IPA, syllables, articulation steps,
    and common phonological pitfalls) for any queried word. Never fabricates CMU IPA.
    """
    lang = (language or "en").lower().split("-")[0]
    cleaned = clean_word(raw_word)

    if not cleaned:
        return {
            "found": False,
            "in_dictionary": False,
            "word": raw_word,
            "language": lang,
            "message": "Please enter a valid word to look up.",
        }

    if lang not in SUPPORTED_LANGUAGES:
        return {
            "found": False,
            "in_dictionary": False,
            "word": cleaned,
            "language": lang,
            "supported": False,
            "message": f"Pronunciation lookup is not yet supported for language '{lang}'. Currently supported: English (full IPA dictionary), plus Spanish, French, German, and Hindi.",
        }

    if lang == "en":
        ascii_word = re.sub(r"[^a-z']", "", cleaned)
        phones_list = pronouncing.phones_for_word(ascii_word) if ascii_word else []

        if not phones_list:
            return {
                "found": False,
                "in_dictionary": False,
                "supported": True,
                "word": cleaned,
                "language": "en",
                "source": "CMU Pronouncing Dictionary",
                "ipa": None,
                "phonemes": [],
                "syllables": [],
                "syllable_count": 0,
                "articulation_instructions": [],
                "common_mistakes": [],
                "message": (
                    f"'{cleaned}' was not found in the verified CMU Pronouncing Dictionary, so an IPA transcription cannot be reliably generated. Check the spelling or try a base word."
                ),
            }

        primary_arpa = phones_list[0].split()
        syllables = _syllabify_arpabet(primary_arpa)
        full_ipa = f"/{'.'.join(s['ipa'] for s in syllables)}/"
        flat_phonemes = [arpa_to_ipa(tok) for tok in primary_arpa]
        alternate_ipas = []
        for alt in phones_list[1:3]:
            alt_sylls = _syllabify_arpabet(alt.split())
            alternate_ipas.append(f"/{'.'.join(s['ipa'] for s in alt_sylls)}/")

        # Build sound-by-sound articulation guide from key consonants & unique sounds
        articulation_instructions = []
        seen_sounds = set()
        for ph in flat_phonemes:
            if ph in seen_sounds:
                continue
            seen_sounds.add(ph)
            if ph in PHONEME_KNOWLEDGE:
                info = get_phoneme_info(ph)
                articulation_instructions.append(
                    {
                        "phoneme": ph,
                        "sound_label": info["sound_label"],
                        "tongue_placement": info["tongue_placement"],
                        "airflow": info["airflow"],
                        "practice_cue": info["practice_cue"],
                    }
                )

        if not articulation_instructions:
            # Pure vowel word fallback
            info = get_phoneme_info(flat_phonemes[0])
            articulation_instructions.append(
                {
                    "phoneme": flat_phonemes[0],
                    "sound_label": info["sound_label"],
                    "tongue_placement": info["tongue_placement"],
                    "airflow": info["airflow"],
                    "practice_cue": info["practice_cue"],
                }
            )

        return {
            "found": True,
            "in_dictionary": True,
            "supported": True,
            "word": ascii_word,
            "language": "en",
            "source": "CMU Pronouncing Dictionary (Verified)",
            "ipa": full_ipa,
            "alternate_ipas": alternate_ipas,
            "phonemes": flat_phonemes,
            "syllables": syllables,
            "syllable_count": len(syllables),
            "articulation_instructions": articulation_instructions[:5],
            "common_mistakes": _build_mistakes_for_word(flat_phonemes, ascii_word),
            "message": f"Verified dictionary pronunciation loaded for '{ascii_word}'.",
        }

    # Non-English supported languages (es, fr, de, hi) -> honest rule-based limitation note
    variants = get_word_phoneme_variants(cleaned, lang)
    phonemes = variants[0] if variants else []
    return {
        "found": bool(phonemes),
        "in_dictionary": False,
        "supported": True,
        "word": cleaned,
        "language": lang,
        "source": f"Rule-based {lang.upper()} Phonetic Approximation",
        "ipa": f"/{' '.join(phonemes)}/" if phonemes else None,
        "alternate_ipas": [],
        "phonemes": phonemes,
        "syllables": [{"ipa": " ".join(phonemes), "phonemes": phonemes, "stress": 0}] if phonemes else [],
        "syllable_count": max(1, len(phonemes) // 2) if phonemes else 0,
        "articulation_instructions": [
            {
                "phoneme": phonemes[0] if phonemes else cleaned[0],
                "sound_label": f"{lang.upper()} Sound Guide",
                "tongue_placement": "Use Listen and Slow audio to hear the native syllable rhythm clearly.",
                "airflow": "Keep breath steady and release final sounds cleanly.",
                "practice_cue": "Full dictionary IPA syllable verification is available for English; audio assessment still evaluates clarity.",
            }
        ],
        "common_mistakes": [
            f"Note: Full dictionary syllable breakdown is available for English words; this {lang.upper()} breakdown uses phonetic rules."
        ],
        "message": f"Showing phonetic approximation for '{cleaned}' ({lang.upper()}).",
    }


def recommend_words_for_phonemes(
    target_phonemes: List[Dict[str, object]],
    limit_per_phoneme: int = 8,
    offset: int = 0,
    exclude_words: Optional[List[str]] = None,
) -> List[Dict[str, object]]:
    """
    Given the user's real detected difficulty phonemes (e.g. /θ/, /ʃ/, /v/),
    searches the 134,000-word CMU dictionary for words sharing those actual target phonemes.
    """
    exclude = {clean_word(w) for w in (exclude_words or [])}
    index = _cached_english_ipa_index()
    groups = []

    for item in target_phonemes:
        target_p = item.get("target_phoneme")
        if not target_p:
            continue
        info = get_phoneme_info(target_p)

        matches = [
            (word, ipa)
            for word, ipa in index
            if word not in exclude
            and _is_clean_english_word(word)
            and target_p in ipa
            and 2 <= len(ipa) <= 7
        ]

        # Prioritize common practice words + user's natural vocabulary
        matches_sorted = sorted(matches, key=lambda x: _word_rank_key(x[0]))
        sliced = matches_sorted[offset : offset + limit_per_phoneme]

        words_payload = []
        for w, ipa_tuple in sliced:
            phones = pronouncing.phones_for_word(w)
            sylls = _syllabify_arpabet(phones[0].split()) if phones else []
            ipa_str = f"/{'.'.join(s['ipa'] for s in sylls)}/" if sylls else f"/{''.join(ipa_tuple)}/"
            words_payload.append(
                {
                    "word": w,
                    "ipa": ipa_str,
                    "phonemes": list(ipa_tuple),
                    "syllable_count": len(sylls) if sylls else 1,
                }
            )

        groups.append(
            {
                "target_phoneme": target_p,
                "sound_label": item.get("sound_label") or info["sound_label"],
                "top_substitute": item.get("top_substitute"),
                "status": item.get("status", "active_difficulty"),
                "articulation_cue": info["tongue_placement"],
                "total_available": len(matches_sorted),
                "has_more": (offset + limit_per_phoneme) < len(matches_sorted),
                "words": words_payload,
            }
        )

    return groups
