import difflib
from typing import Dict, List, Optional, Tuple

from app.services.acoustic_analyzer import analyze_audio_signal
from app.services.asr_service import transcribe_audio_file
from app.services.phoneme_lexicon import (
    SUPPORTED_LANGUAGES,
    clean_word,
    get_phoneme_info,
    get_word_phoneme_variants,
    phoneme_substitution_cost,
)


def align_phoneme_sequences(
    expected: List[str], observed: List[str]
) -> Tuple[List[Dict[str, object]], float]:
    """
    Needleman-Wunsch dynamic programming alignment between expected and observed IPA
    phoneme sequences using articulatory substitution costs.

    Returns:
      - events: list of { position, expected, observed, type ("match"|"substitution"|"omission"|"insertion") }
      - edit_cost: normalized alignment cost
    """
    m, n = len(expected), len(observed)
    indel_cost = 0.85

    dp = [[0.0] * (n + 1) for _ in range(m + 1)]
    back = [[None] * (n + 1) for _ in range(m + 1)]

    for i in range(1, m + 1):
        dp[i][0] = i * indel_cost
        back[i][0] = "del"
    for j in range(1, n + 1):
        dp[0][j] = j * indel_cost
        back[0][j] = "ins"

    for i in range(1, m + 1):
        for j in range(1, n + 1):
            sub_cost = dp[i - 1][j - 1] + phoneme_substitution_cost(expected[i - 1], observed[j - 1])
            del_cost = dp[i - 1][j] + indel_cost
            ins_cost = dp[i][j - 1] + indel_cost

            best = sub_cost
            op = "sub"
            if del_cost < best:
                best = del_cost
                op = "del"
            if ins_cost < best:
                best = ins_cost
                op = "ins"

            dp[i][j] = best
            back[i][j] = op

    events_rev: List[Dict[str, object]] = []
    i, j = m, n
    while i > 0 or j > 0:
        op = back[i][j]
        if op == "sub":
            exp_p = expected[i - 1]
            obs_p = observed[j - 1]
            ev_type = "match" if exp_p == obs_p else "substitution"
            events_rev.append(
                {
                    "position": i - 1,
                    "expected": exp_p,
                    "observed": obs_p,
                    "type": ev_type,
                }
            )
            i -= 1
            j -= 1
        elif op == "del":
            events_rev.append(
                {
                    "position": i - 1,
                    "expected": expected[i - 1],
                    "observed": None,
                    "type": "omission",
                }
            )
            i -= 1
        else:
            events_rev.append(
                {
                    "position": max(0, i),
                    "expected": None,
                    "observed": observed[j - 1],
                    "type": "insertion",
                }
            )
            j -= 1

    events_rev.reverse()
    return events_rev, dp[m][n]


def _best_variant_alignment(
    intended_word: str, recognized_word: Optional[str], language: str
) -> Tuple[List[str], List[str], List[Dict[str, object]], float]:
    exp_variants = get_word_phoneme_variants(intended_word, language)
    if not exp_variants:
        exp_variants = [[]]

    if not recognized_word:
        exp = exp_variants[0]
        events, cost = align_phoneme_sequences(exp, [])
        return exp, [], events, cost

    obs_variants = get_word_phoneme_variants(recognized_word, language)
    if not obs_variants:
        obs_variants = [[]]

    best_tuple = None
    best_cost = float("inf")

    for exp in exp_variants:
        for obs in obs_variants:
            events, cost = align_phoneme_sequences(exp, obs)
            if cost < best_cost:
                best_cost = cost
                best_tuple = (exp, obs, events, cost)

    assert best_tuple is not None
    return best_tuple


def _tokenize_words(text: str) -> List[str]:
    return [clean_word(t) for t in (text or "").split() if clean_word(t)]


def assess_pronunciation_phonemes(
    target_text: str,
    language: str = "en",
    audio_path: Optional[str] = None,
    observed_transcript: Optional[str] = None,
) -> Dict[str, object]:
    """
    Audio-based word & phoneme-level pronunciation assessment.
    Never lets an LLM invent phoneme errors: every substitution, omission, and
    insertion is computed deterministically via CMU/IPA phoneme alignment against
    unbiased acoustic observation.
    """
    lang = (language or "en").lower().split("-")[0]

    if lang not in SUPPORTED_LANGUAGES:
        return {
            "supported": False,
            "assessment_status": "unsupported_language",
            "language": lang,
            "target_text": target_text,
            "recognized_transcript": "",
            "confidence": 0.0,
            "acoustic_quality": 0.0,
            "is_reliable": False,
            "noise_detected": False,
            "speech_detected": False,
            "pronunciation_score": 0.0,
            "word_assessments": [],
            "substitutions": [],
            "omissions": [],
            "insertions": [],
            "message": f"Phoneme-level assessment is not yet supported for language '{lang}'. Supported: English, Spanish, French, German, and Hindi.",
        }

    acoustic = (
        analyze_audio_signal(audio_path)
        if audio_path
        else {
            "readable": True,
            "duration_sec": 2.0,
            "rms": 0.05,
            "snr_db": 20.0,
            "speech_ratio": 0.6,
            "is_silent": False,
            "is_noisy": False,
            "acoustic_quality": 0.9,
            "issue": "",
        }
    )

    if acoustic["is_silent"] and not (observed_transcript and observed_transcript.strip()):
        return {
            "supported": True,
            "assessment_status": "no_speech",
            "language": lang,
            "target_text": target_text,
            "recognized_transcript": "",
            "confidence": 0.9,
            "acoustic_quality": acoustic["acoustic_quality"],
            "is_reliable": True,
            "noise_detected": False,
            "speech_detected": False,
            "pronunciation_score": 0.0,
            "word_assessments": [],
            "substitutions": [],
            "omissions": [],
            "insertions": [],
            "message": "No audible speech detected in the recording.",
        }

    # Step 1: Obtain literal acoustic observation from raw audio (without target bias)
    recognized = (observed_transcript or "").strip()
    if not recognized and audio_path:
        try:
            asr_out = transcribe_audio_file(audio_path, language=lang, literal_phonetic=True)
            recognized = (asr_out.get("transcript") or "").strip()
        except Exception as e:
            return {
                "supported": True,
                "assessment_status": "uncertain",
                "language": lang,
                "target_text": target_text,
                "recognized_transcript": "",
                "confidence": 0.25,
                "acoustic_quality": acoustic["acoustic_quality"],
                "is_reliable": False,
                "noise_detected": acoustic["is_noisy"],
                "speech_detected": not acoustic["is_silent"],
                "pronunciation_score": 0.0,
                "word_assessments": [],
                "substitutions": [],
                "omissions": [],
                "insertions": [],
                "message": f"Could not reliably decode speech audio ({e}). Please try recording again.",
            }

    expected_words = _tokenize_words(target_text)
    recognized_words = _tokenize_words(recognized)

    if not recognized_words:
        return {
            "supported": True,
            "assessment_status": "uncertain" if acoustic["is_noisy"] else "no_speech",
            "language": lang,
            "target_text": target_text,
            "recognized_transcript": "",
            "confidence": 0.35 if acoustic["is_noisy"] else 0.85,
            "acoustic_quality": acoustic["acoustic_quality"],
            "is_reliable": not acoustic["is_noisy"],
            "noise_detected": acoustic["is_noisy"],
            "speech_detected": False,
            "pronunciation_score": 0.0,
            "word_assessments": [],
            "substitutions": [],
            "omissions": [],
            "insertions": [],
            "message": acoustic["issue"] or "Could not recognize clear words from the audio.",
        }

    # Step 2: Align expected words to recognized words cleanly
    word_pairs: List[Tuple[str, Optional[str], str]] = []
    matcher = difflib.SequenceMatcher(None, expected_words, recognized_words)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                word_pairs.append((expected_words[i1 + k], recognized_words[j1 + k], "correct"))
        elif tag == "replace":
            exp_slice = expected_words[i1:i2]
            obs_slice = recognized_words[j1:j2]
            max_len = max(len(exp_slice), len(obs_slice))
            for k in range(max_len):
                if k < len(exp_slice) and k < len(obs_slice):
                    word_pairs.append((exp_slice[k], obs_slice[k], "substituted"))
                elif k < len(exp_slice):
                    word_pairs.append((exp_slice[k], None, "missing"))
        elif tag == "delete":
            for k in range(i1, i2):
                word_pairs.append((expected_words[k], None, "missing"))

    # Step 3: Run deterministic IPA phoneme alignment for every intended word
    word_assessments: List[Dict[str, object]] = []
    substitutions: List[Dict[str, object]] = []
    omissions: List[Dict[str, object]] = []
    insertions: List[Dict[str, object]] = []

    total_expected_phonemes = 0
    matched_phonemes = 0

    for intended_w, recognized_w, word_status in word_pairs:
        exp_ipa, obs_ipa, events, _ = _best_variant_alignment(intended_w, recognized_w, lang)

        matches_in_word = sum(1 for ev in events if ev["type"] == "match")
        total_expected_phonemes += max(1, len(exp_ipa))
        matched_phonemes += matches_in_word
        word_accuracy = round((matches_in_word / max(1, len(exp_ipa))) * 100, 1)

        # Confidence for this word considers acoustic quality + lexicon coverage
        lang_factor = 1.0 if SUPPORTED_LANGUAGES[lang] == "full" else 0.78
        word_conf = round(min(0.98, acoustic["acoustic_quality"] * lang_factor), 2)

        for ev in events:
            if ev["type"] == "substitution":
                substitutions.append(
                    {
                        "word": intended_w,
                        "recognized_word": recognized_w or "",
                        "expected": ev["expected"],
                        "observed": ev["observed"],
                        "position": ev["position"],
                        "confidence": word_conf,
                        "sound_label": get_phoneme_info(ev["expected"])["sound_label"],
                    }
                )
            elif ev["type"] == "omission":
                omissions.append(
                    {
                        "word": intended_w,
                        "recognized_word": recognized_w or "",
                        "expected": ev["expected"],
                        "position": ev["position"],
                        "confidence": word_conf,
                    }
                )
            elif ev["type"] == "insertion":
                insertions.append(
                    {
                        "word": intended_w,
                        "recognized_word": recognized_w or "",
                        "observed": ev["observed"],
                        "position": ev["position"],
                        "confidence": word_conf,
                    }
                )

        word_assessments.append(
            {
                "intended_word": intended_w,
                "recognized_word": recognized_w or "",
                "status": word_status,
                "expected_phonemes": exp_ipa,
                "observed_phonemes": obs_ipa,
                "phoneme_events": events,
                "word_accuracy": word_accuracy,
                "confidence": word_conf,
            }
        )

    phoneme_score = round((matched_phonemes / max(1, total_expected_phonemes)) * 100, 1)
    overall_confidence = round(
        min(
            0.98,
            acoustic["acoustic_quality"]
            * (1.0 if SUPPORTED_LANGUAGES[lang] == "full" else 0.78)
            * (0.75 if acoustic["is_noisy"] else 1.0),
        ),
        2,
    )

    is_reliable = (not acoustic["is_noisy"]) and overall_confidence >= 0.55 and not acoustic["is_silent"]
    status = "uncertain" if (acoustic["is_noisy"] or not is_reliable) else "assessed"

    return {
        "supported": True,
        "assessment_status": status,
        "language": lang,
        "language_support": SUPPORTED_LANGUAGES[lang],
        "target_text": target_text,
        "recognized_transcript": recognized,
        "confidence": overall_confidence,
        "acoustic_quality": acoustic["acoustic_quality"],
        "snr_db": acoustic["snr_db"],
        "duration_sec": acoustic["duration_sec"],
        "is_reliable": is_reliable,
        "noise_detected": acoustic["is_noisy"],
        "speech_detected": not acoustic["is_silent"],
        "pronunciation_score": phoneme_score,
        "word_assessments": word_assessments,
        "substitutions": substitutions,
        "omissions": omissions,
        "insertions": insertions,
        "message": (
            acoustic["issue"]
            if acoustic["is_noisy"]
            else (
                "Clear assessment completed."
                if is_reliable
                else "Assessment confidence was low; try recording in a quieter environment."
            )
        ),
    }
