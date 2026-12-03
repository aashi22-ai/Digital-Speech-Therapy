import logging
import os
import threading
from google import genai
from google.genai import types
from app.core import config

logger = logging.getLogger(__name__)

_whisper_model = None
_whisper_lock = threading.Lock()

MIME_MAP = {
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
}

LANG_NAMES = {
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "hi": "Hindi (in Devanagari script)",
    "it": "Italian",
    "ja": "Japanese",
}


def _get_whisper_model():
    """Lazy-load faster-whisper only if cloud ASR fallback is needed."""
    global _whisper_model
    if _whisper_model is None:
        with _whisper_lock:
            if _whisper_model is None:
                from faster_whisper import WhisperModel

                _whisper_model = WhisperModel(
                    config.WHISPER_MODEL_SIZE,
                    device=config.WHISPER_DEVICE,
                    compute_type=config.WHISPER_COMPUTE_TYPE,
                )
    return _whisper_model


def _transcribe_with_gemini(
    file_path: str, language: str | None = None, literal_phonetic: bool = False
) -> dict:
    with open(file_path, "rb") as f:
        audio_bytes = f.read()

    if not audio_bytes or len(audio_bytes) < 200:
        return {"transcript": "", "language": language or "en"}

    ext = os.path.splitext(file_path)[1].lower()
    mime_type = MIME_MAP.get(ext, "audio/webm")
    lang_label = LANG_NAMES.get((language or "").lower(), language or "the spoken language")

    if literal_phonetic:
        prompt = (
            f"Listen strictly to the raw speech sounds in this {lang_label} audio. "
            "Transcribe LITERALLY what was pronounced acoustically WITHOUT correcting mispronunciations, grammar, or spelling based on context. "
            "For example, if the audio sounds like 'tree' instead of 'three', 'tink' instead of 'think', or 'dat' instead of 'that', output 'tree', 'tink', or 'dat'. "
            "Do NOT translate. Return ONLY the literally heard words. If silent or unintelligible noise, return an empty string."
        )
    else:
        prompt = (
            f"Transcribe the EXACT words spoken in this audio verbatim in the language actually spoken by the speaker. "
            f"The expected practice language is {lang_label}. "
            f"If the speaker speaks {lang_label}, transcribe accurately in {lang_label}. "
            "CRITICAL: If the speaker speaks a DIFFERENT language (for example English instead of French), transcribe the spoken words verbatim in the language actually spoken. "
            "NEVER translate words from another language into the expected language, and NEVER guess or insert words that were not actually spoken. "
            "Do NOT add quotes, labels, or commentary. If the audio is silent or contains no intelligible speech, return an empty string."
        )

    client = genai.Client(api_key=config.GEMINI_API_KEY)
    models_to_try = [config.GEMINI_ASR_MODEL, "gemini-3.1-flash-lite"]
    last_err = None

    for model_name in dict.fromkeys(models_to_try):
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                    prompt,
                ],
            )
            text = (resp.text or "").strip()
            # Filter out accidental non-speech placeholders if Gemini returns them
            if text.lower() in {"", "none", "silence", "[silence]", "(silence)", '""', "''"}:
                text = ""
            return {"transcript": text, "language": language or "en"}
        except Exception as e:
            last_err = e
            logger.warning("Gemini ASR (%s) failed: %s", model_name, e)

    raise RuntimeError(f"Gemini ASR failed: {last_err}")


def transcribe_audio_file(
    file_path: str, language: str | None = None, literal_phonetic: bool = False
) -> dict:
    """
    Runs fast, accurate speech-to-text across English, Hindi (Devanagari), Spanish, French, and German.
    Uses Gemini multimodal transcription first (~1.5s, 0 extra RAM, preserves exact Hindi Devanagari)
    and falls back to lazy-loaded faster-whisper if Gemini is unavailable.
    """
    if config.GEMINI_API_KEY:
        try:
            return _transcribe_with_gemini(
                file_path, language=language, literal_phonetic=literal_phonetic
            )
        except Exception as e:
            logger.warning("Cloud ASR failed (%s); falling back to faster-whisper.", e)

    model = _get_whisper_model()
    segments, info = model.transcribe(file_path, beam_size=3, language=language, vad_filter=True)
    full_text = " ".join(segment.text.strip() for segment in segments)

    return {
        "transcript": full_text.strip(),
        "language": info.language,
    }
