import os
import shutil
import tempfile
from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.services.exercise_generator_service import generate_personalized_exercises
from app.services.hindi_phonetics_service import generate_hindi_similar_words
from app.services.similar_words_service import generate_similar_words
from app.services.phoneme_assessment_service import assess_pronunciation_phonemes
from app.services.pronunciation_guide_service import (
    lookup_word_guide,
    recommend_words_for_phonemes,
)

router = APIRouter()


class GenerateExercisesRequest(BaseModel):
    target_phoneme: str
    observed_phoneme: Optional[str] = None
    struggle_words: List[str] = []
    levels: List[int] = [1, 2, 3, 4, 5]
    language: str = "en"
    mastery_score: float = 0.0
    exclude_titles: List[str] = []


class PhonemeTargetItem(BaseModel):
    target_phoneme: str
    sound_label: Optional[str] = None
    top_substitute: Optional[str] = None
    status: str = "active_difficulty"


class GuideRecommendationsRequest(BaseModel):
    phoneme_targets: List[PhonemeTargetItem] = []
    limit_per_phoneme: int = 8
    offset: int = 0
    exclude_words: List[str] = []


class HindiSimilarWordsRequest(BaseModel):
    target_text: str
    focus_word: Optional[str] = None
    count: int = 6


class SimilarWordsRequest(BaseModel):
    target_text: str
    language: str = "en"
    focus_word: Optional[str] = None
    count: int = 6


@router.post("/assess-phonemes")
async def assess_phonemes_endpoint(
    target_text: str = Form(...),
    language: str = Form("en"),
    observed_transcript: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
):
    """
    Runs audio-based word & phoneme-level pronunciation assessment:
    decodes audio signal quality, obtains unbiased acoustic phoneme observation,
    and deterministically aligns expected vs observed IPA phonemes.
    """
    tmp_path = None
    try:
        if file is not None:
            suffix = os.path.splitext(file.filename or "")[1] or ".webm"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                shutil.copyfileobj(file.file, tmp)
                tmp_path = tmp.name

        result = assess_pronunciation_phonemes(
            target_text=target_text,
            language=language,
            audio_path=tmp_path,
            observed_transcript=observed_transcript,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Phoneme assessment failed: {str(e)}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@router.post("/generate-exercises")
async def generate_exercises_endpoint(payload: GenerateExercisesRequest):
    """
    Generates and phonetically validates targeted Level 1-5 personalized
    pronunciation exercises for a detected recurring phoneme difficulty.
    """
    try:
        return generate_personalized_exercises(
            target_phoneme=payload.target_phoneme,
            observed_phoneme=payload.observed_phoneme,
            struggle_words=payload.struggle_words,
            levels=payload.levels,
            language=payload.language,
            mastery_score=payload.mastery_score,
            exclude_titles=payload.exclude_titles,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Exercise generation failed: {str(e)}")


@router.get("/guide/lookup")
async def guide_lookup_endpoint(word: str, language: str = "en"):
    """
    Looks up verified dictionary IPA, syllable breakdown, articulation cues,
    and common phonological pitfalls for a searched word.
    """
    return lookup_word_guide(word, language=language)


@router.post("/guide/recommendations")
async def guide_recommendations_endpoint(payload: GuideRecommendationsRequest):
    """
    Returns phonetically matched CMU dictionary words containing each user's
    identified difficulty phoneme(s), supporting pagination for discovering more words.
    """
    targets = [t.model_dump() for t in payload.phoneme_targets]
    return {
        "groups": recommend_words_for_phonemes(
            target_phonemes=targets,
            limit_per_phoneme=payload.limit_per_phoneme,
            offset=payload.offset,
            exclude_words=payload.exclude_words,
        )
    }


@router.post("/hindi/similar-words")
async def hindi_similar_words_endpoint(payload: HindiSimilarWordsRequest):
    """
    Generates phonetically similar Hindi words in Devanagari script dynamically
    for the target Hindi phrase or selected focus word.
    """
    try:
        return generate_hindi_similar_words(
            target_text=payload.target_text,
            focus_word=payload.focus_word,
            count=max(3, min(10, payload.count)),
        )
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Could not generate similar Hindi words: {str(e)}"
        )


@router.post("/similar-words")
async def similar_words_endpoint(payload: SimilarWordsRequest):
    """
    Generates rhyming / phonetically similar practice words dynamically
    for any supported language (en, es, fr, de, hi, it, ja).
    """
    try:
        return generate_similar_words(
            target_text=payload.target_text,
            language=payload.language,
            focus_word=payload.focus_word,
            count=max(3, min(10, payload.count)),
        )
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Could not generate similar words: {str(e)}"
        )
