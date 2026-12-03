import difflib
import re
import unicodedata

# Strip sentence punctuation, keep Unicode letters/combining marks/digits and internal apostrophes.
_PUNCT_STRIP_RE = re.compile(r"[^\w\s'\u0900-\u097F]", re.UNICODE)
_APOSTROPHES_RE = re.compile(r"[’‘ʼ`]")
_MULTI_SPACE_RE = re.compile(r"\s+")
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_RE = re.compile(r"[a-zA-ZÀ-ÿ]")


def normalize_phrase_text(text: str) -> str:
    """Normalizes harmless punctuation, apostrophe styles, casing, and whitespace while keeping accents intact."""
    nfc = unicodedata.normalize("NFC", text or "")
    cleaned = _APOSTROPHES_RE.sub("'", nfc)
    cleaned = cleaned.replace("।", " ").replace("॥", " ").replace("-", " ")
    cleaned = _PUNCT_STRIP_RE.sub(" ", cleaned)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip().lower()
    # Trim orphan apostrophes not inside a word
    tokens = [tok.strip("'") for tok in cleaned.split() if tok.strip("'")]
    return " ".join(tokens)


def tokenize_phrase(text: str) -> list:
    normalized = normalize_phrase_text(text)
    return normalized.split() if normalized else []


def compute_word_diff(target_text: str, transcript: str) -> dict:
    """
    Deterministic word-level sequence comparison between expected target text
    and transcribed user speech using Unicode-NFC accent-preserving tokens.
    """
    target_words = tokenize_phrase(target_text)
    said_words = tokenize_phrase(transcript)

    matcher = difflib.SequenceMatcher(None, target_words, said_words, autojunk=False)

    word_diff = []
    extra_words = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for w in target_words[i1:i2]:
                word_diff.append({"word": w, "status": "correct"})
        elif tag == "replace":
            for w in target_words[i1:i2]:
                word_diff.append({"word": w, "status": "different"})
            extra_words.extend(said_words[j1:j2])
        elif tag == "delete":
            for w in target_words[i1:i2]:
                word_diff.append({"word": w, "status": "missing"})
        elif tag == "insert":
            extra_words.extend(said_words[j1:j2])

    return {"word_diff": word_diff, "extra_words": extra_words}


def validate_exact_phrase(
    target_text: str,
    transcript: str,
    language: str = "en",
    detected_language: str | None = None,
) -> dict:
    """
    Separates strict phrase matching from pronunciation quality scoring.
    Requires ALL target words in the exact order with NO missing words,
    NO substituted words, and NO extra words.
    """
    target_words = tokenize_phrase(target_text)
    said_words = tokenize_phrase(transcript)
    diff_result = compute_word_diff(target_text, transcript)
    word_diff = diff_result["word_diff"]
    extra_words = diff_result["extra_words"]

    expected_count = len(target_words)
    said_count = len(said_words)
    correct_count = sum(1 for item in word_diff if item["status"] == "correct")
    different_count = sum(1 for item in word_diff if item["status"] == "different")
    missing_count = sum(1 for item in word_diff if item["status"] == "missing")
    extra_count = len(extra_words)

    if not said_words:
        return {
            "phrase_matched": False,
            "validation_status": "empty_or_unreliable",
            "validation_message": "No clear speech was detected. Please tap Retry and speak the exact sentence shown above.",
            "word_diff": word_diff,
            "extra_words": extra_words,
            "strict_word_accuracy": 0.0,
            "matched_count": 0,
            "expected_count": expected_count,
        }

    base_lang = (language or "en").lower().split("-")[0]
    det_lang = (detected_language or "").lower().split("-")[0] if detected_language else None

    # Detect obvious script mismatch (e.g., English transcript when target is Devanagari Hindi)
    target_has_dev = bool(_DEVANAGARI_RE.search(target_text or ""))
    said_has_dev = bool(_DEVANAGARI_RE.search(transcript or ""))
    said_has_latin = bool(_LATIN_RE.search(transcript or ""))

    if target_has_dev and said_has_latin and not said_has_dev:
        return {
            "phrase_matched": False,
            "validation_status": "wrong_language",
            "validation_message": "Incorrect phrase. Please speak the exact Hindi sentence shown above.",
            "word_diff": [{"word": w, "status": "different"} for w in target_words],
            "extra_words": said_words,
            "strict_word_accuracy": 0.0,
            "matched_count": 0,
            "expected_count": expected_count,
        }

    if det_lang and base_lang and det_lang != base_lang and correct_count < expected_count:
        return {
            "phrase_matched": False,
            "validation_status": "wrong_language",
            "validation_message": "Incorrect phrase. Please speak the exact sentence shown above in the selected practice language.",
            "word_diff": word_diff,
            "extra_words": extra_words,
            "strict_word_accuracy": 0.0,
            "matched_count": 0,
            "expected_count": expected_count,
        }

    exact_sequence_match = (
        expected_count > 0
        and expected_count == said_count
        and extra_count == 0
        and different_count == 0
        and missing_count == 0
        and target_words == said_words
    )

    if exact_sequence_match:
        return {
            "phrase_matched": True,
            "validation_status": "accepted",
            "validation_message": "Exact target phrase matched.",
            "word_diff": word_diff,
            "extra_words": [],
            "strict_word_accuracy": 100.0,
            "matched_count": expected_count,
            "expected_count": expected_count,
        }

    denominator = max(1, expected_count + extra_count)
    strict_acc = round((correct_count / denominator) * 100, 1)

    if sorted(target_words) == sorted(said_words) and target_words != said_words:
        status = "wrong_order"
        msg = "Incorrect phrase. The words were spoken out of order. Please speak the exact sentence shown above."
    elif extra_count > 0 and missing_count == 0 and different_count == 0:
        status = "extra_words"
        msg = "Incorrect phrase. Extra words were spoken. Please speak only the exact sentence shown above."
    elif correct_count / max(1, expected_count) < 0.35:
        status = "wrong_language_or_phrase"
        msg = "Incorrect phrase. Please speak the exact sentence shown above."
    elif missing_count > 0 and extra_count == 0 and different_count == 0:
        status = "incomplete"
        msg = "Incorrect phrase. Some words were skipped. Please speak the complete sentence shown above."
    else:
        status = "wrong_words"
        msg = "Incorrect phrase. Please speak the exact sentence shown above."

    return {
        "phrase_matched": False,
        "validation_status": status,
        "validation_message": msg,
        "word_diff": word_diff,
        "extra_words": extra_words,
        "strict_word_accuracy": strict_acc,
        "matched_count": correct_count,
        "expected_count": expected_count,
    }
