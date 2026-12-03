import os
import shutil
import tempfile
from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.services.exercise_generator_service import generate_personalized_exercises
from app.services.phoneme_assessment_service import assess_pronunciation_phonemes

router = APIRouter()


class GenerateExercisesRequest(BaseModel):
    target_phoneme: str
    observed_phoneme: Optional[str] = None
    struggle_words: List[str] = []
    levels: List[int] = [1, 2, 3, 4, 5]
    language: str = "en"
    mastery_score: float = 0.0
    exclude_titles: List[str] = []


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
