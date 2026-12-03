from fastapi import APIRouter, HTTPException
from app.schemas.feedback import AnalyzeRequest, AnalyzeResponse
from app.services.llm_service import GeminiConfigurationError, generate_feedback
from app.services.word_diff_service import validate_exact_phrase

router = APIRouter()


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze(payload: AnalyzeRequest):
    """
    Strictly validates that the spoken transcript matches the complete target
    phrase in the target language and order BEFORE awarding passing scores.
    """
    try:
        validation = validate_exact_phrase(
            payload.target_text, payload.transcript, payload.language
        )

        diff_summary = ", ".join(
            f'{item["word"]}={item["status"]}' for item in validation["word_diff"]
        )
        if validation["extra_words"]:
            diff_summary += f'. Extra words said: {", ".join(validation["extra_words"])}'

        if not validation["phrase_matched"]:
            # Never pass or reward incomplete, reordered, extra-word, or wrong-language speech.
            matched = validation["matched_count"]
            if validation["validation_status"] in ("empty_or_unreliable", "wrong_language", "wrong_language_or_phrase") or matched == 0:
                capped_p = 0.0
            else:
                capped_p = float(min(45, round(validation["strict_word_accuracy"] * 0.45)))

            capped_f = float(min(capped_p, round(capped_p * 0.9)))
            return {
                "pronunciation_score": capped_p,
                "fluency_score": capped_f,
                "feedback": validation["validation_message"],
                "word_diff": validation["word_diff"],
                "extra_words": validation["extra_words"],
                "phrase_matched": False,
                "validation_status": validation["validation_status"],
                "validation_message": validation["validation_message"],
            }

        llm_result = generate_feedback(
            payload.transcript, payload.target_text, payload.language, diff_summary
        )
    except GeminiConfigurationError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Feedback generation failed: {str(e)}")

    return {
        **llm_result,
        "word_diff": validation["word_diff"],
        "extra_words": validation["extra_words"],
        "phrase_matched": True,
        "validation_status": "accepted",
        "validation_message": validation["validation_message"],
    }
