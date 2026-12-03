import json
import logging
import re
from typing import Dict, List, Optional

from google import genai
from google.genai import types

from app.core import config
from app.services.phoneme_lexicon import (
    clean_word,
    find_minimal_pairs,
    find_words_with_phoneme,
    get_phoneme_info,
    get_word_phoneme_variants,
    text_contains_phoneme,
)

logger = logging.getLogger(__name__)

LEVEL_META = {
    1: ("awareness", "Sound Awareness & Articulation"),
    2: ("minimal-pair", "Minimal-Pair Discrimination"),
    3: ("word", "Targeted Word Pronunciation"),
    4: ("sentence", "Targeted Sentence Practice"),
    5: ("conversation", "Guided Free Conversation"),
}


def _validate_exercise_item(item: dict, target_phoneme: str, language: str) -> bool:
    """
    Validates that generated exercises contain authentic phonetic targets rather
    than hallucinated or off-target words.
    """
    target_text = (item.get("target_text") or "").strip()
    if not target_text or len(target_text) < 2:
        return False

    level = int(item.get("level", 3))
    if level == 1:
        # Level 1 awareness drills may include syllable cues alongside target words
        return True

    if language == "en":
        # Levels 2, 3, 4 must contain words verified to include the target phoneme
        if level in (2, 3, 4):
            return text_contains_phoneme(target_text, target_phoneme, language)

    return True


def _build_algorithmic_exercises(
    target_phoneme: str,
    observed_phoneme: Optional[str],
    struggle_words: List[str],
    levels: List[int],
    language: str,
    exclude_titles: Optional[List[str]] = None,
) -> List[Dict[str, object]]:
    """
    Deterministic CMU-phoneme-backed generator that guarantees valid exercises across
    all 5 levels for ANY assessable phoneme, used directly or to supplement LLM output.
    """
    info = get_phoneme_info(target_phoneme)
    obs_info = get_phoneme_info(observed_phoneme) if observed_phoneme else None
    sound_label = info["sound_label"]
    obs_label = obs_info["sound_label"] if obs_info else None
    seen_titles = {t.lower() for t in (exclude_titles or [])}

    # Gather verified target words (prioritizing struggle words that genuinely have target_phoneme)
    verified_struggles = [
        clean_word(w)
        for w in struggle_words
        if text_contains_phoneme(w, target_phoneme, language)
    ]
    lexicon_words = [
        item["word"]
        for item in find_words_with_phoneme(target_phoneme, limit=18, exclude_words=verified_struggles)
    ]
    all_target_words = list(dict.fromkeys(verified_struggles + lexicon_words))
    if not all_target_words:
        all_target_words = ["practice"]

    minimal_pairs = (
        find_minimal_pairs(target_phoneme, observed_phoneme, limit=6)
        if language == "en"
        else []
    )

    generated: List[Dict[str, object]] = []

    for lvl in levels:
        ex_type, level_name = LEVEL_META.get(lvl, ("word", "Practice"))

        if lvl == 1:
            sample_w = all_target_words[0]
            cue_title = f"Feel the {sound_label} Airflow"
            generated.append(
                {
                    "level": 1,
                    "level_name": level_name,
                    "exercise_type": ex_type,
                    "title": cue_title,
                    "prompt": f"Let's warm up your /{target_phoneme}/ placement slowly before full words.",
                    "target_text": sample_w,
                    "phonetic_guide": f"/{' '.join(get_word_phoneme_variants(sample_w, language)[0])}/"
                    if get_word_phoneme_variants(sample_w, language)
                    else f"/{target_phoneme}/",
                    "articulation_cues": f"{info['tongue_placement']} {info['airflow']} {info['practice_cue']}",
                    "focus_words": [sample_w],
                    "contrast_pair": None,
                }
            )

        elif lvl == 2:
            pairs_to_use = minimal_pairs[:3]
            if pairs_to_use:
                for p in pairs_to_use:
                    title = f"Contrast: {p['target_word'].capitalize()} vs {p['contrast_word'].capitalize()}"
                    if title.lower() in seen_titles:
                        continue
                    seen_titles.add(title.lower())
                    generated.append(
                        {
                            "level": 2,
                            "level_name": level_name,
                            "exercise_type": ex_type,
                            "title": title,
                            "prompt": (
                                f"Hear and speak the difference between /{target_phoneme}/ in '{p['target_word']}' "
                                f"and /{observed_phoneme or 'contrast'}/ in '{p['contrast_word']}'. Focus on saying '{p['target_word']}' clearly."
                            ),
                            "target_text": p["target_word"],
                            "phonetic_guide": f"Target: /{' '.join(p['target_phonemes'])}/ vs Contrast: /{' '.join(p['contrast_phonemes'])}/",
                            "articulation_cues": f"{info['tongue_placement']} Keep {sound_label} distinct from {obs_label or 'the stop sound'}.",
                            "focus_words": [p["target_word"], p["contrast_word"]],
                            "contrast_pair": p,
                        }
                    )
            else:
                w = all_target_words[min(1, len(all_target_words) - 1)]
                generated.append(
                    {
                        "level": 2,
                        "level_name": level_name,
                        "exercise_type": ex_type,
                        "title": f"{sound_label} Contrast Drill: {w.capitalize()}",
                        "prompt": f"Speak '{w}' slowly while paying close attention to the /{target_phoneme}/ release.",
                        "target_text": w,
                        "phonetic_guide": f"/{target_phoneme}/",
                        "articulation_cues": info["tongue_placement"],
                        "focus_words": [w],
                        "contrast_pair": None,
                    }
                )

        elif lvl == 3:
            for w in all_target_words[:4]:
                title = f"{sound_label} Word Drill: {w.capitalize()}"
                if title.lower() in seen_titles:
                    continue
                seen_titles.add(title.lower())
                variants = get_word_phoneme_variants(w, language)
                phon = f"/{' '.join(variants[0])}/" if variants else f"/{target_phoneme}/"
                generated.append(
                    {
                        "level": 3,
                        "level_name": level_name,
                        "exercise_type": ex_type,
                        "title": title,
                        "prompt": f"Pronounce '{w}' cleanly with steady breath on the /{target_phoneme}/ sound.",
                        "target_text": w,
                        "phonetic_guide": phon,
                        "articulation_cues": f"{info['tongue_placement']} {info['airflow']}",
                        "focus_words": [w],
                        "contrast_pair": None,
                    }
                )

        elif lvl == 4:
            focus = all_target_words[:3]
            w1 = focus[0] if len(focus) > 0 else "this"
            w2 = focus[1] if len(focus) > 1 else w1
            w3 = focus[2] if len(focus) > 2 else w2
            sentences = [
                f"I practiced {w1} and {w2} carefully today.",
                f"Please say {w1}, {w2}, and {w3} with clear rhythm.",
            ]
            for idx, sent in enumerate(sentences):
                title = f"{sound_label} Fluency Sentence #{idx + 1}"
                if title.lower() in seen_titles:
                    continue
                seen_titles.add(title.lower())
                generated.append(
                    {
                        "level": 4,
                        "level_name": level_name,
                        "exercise_type": ex_type,
                        "title": title,
                        "prompt": f"Speak this natural sentence smoothly without rushing your {sound_label} words.",
                        "target_text": sent,
                        "phonetic_guide": f"Focus sounds: /{target_phoneme}/ in {', '.join(focus)}",
                        "articulation_cues": f"{info['airflow']} {info['practice_cue']}",
                        "focus_words": focus,
                        "contrast_pair": None,
                    }
                )

        elif lvl == 5:
            focus = all_target_words[:4]
            w_list = ", ".join(focus[:3])
            sent = f"I think {focus[0]} and {focus[min(1, len(focus)-1)]} sound clearer every day."
            generated.append(
                {
                    "level": 5,
                    "level_name": level_name,
                    "exercise_type": ex_type,
                    "title": f"Real-World {sound_label} Conversation",
                    "prompt": f"Answer aloud in 1-2 natural sentences and naturally include words like: {w_list}.",
                    "target_text": sent,
                    "phonetic_guide": f"Natural fluency goal: clear /{target_phoneme}/ articulation",
                    "articulation_cues": f"Stay relaxed and let air flow through your {sound_label} words: {w_list}.",
                    "focus_words": focus,
                    "contrast_pair": None,
                }
            )

    return generated


def generate_personalized_exercises(
    target_phoneme: str,
    observed_phoneme: Optional[str] = None,
    struggle_words: Optional[List[str]] = None,
    levels: Optional[List[int]] = None,
    language: str = "en",
    mastery_score: float = 0.0,
    exclude_titles: Optional[List[str]] = None,
) -> Dict[str, object]:
    """
    Generates and phonetically validates targeted exercises for levels 1..5.
    Uses Gemini to create engaging, natural sentences & conversational prompts
    grounded in verified CMU minimal pairs and words, with full deterministic fallback.
    """
    lang = (language or "en").lower().split("-")[0]
    req_levels = sorted({lvl for lvl in (levels or [1, 2, 3, 4, 5]) if 1 <= lvl <= 5})
    struggles = list(dict.fromkeys([clean_word(w) for w in (struggle_words or []) if clean_word(w)]))
    info = get_phoneme_info(target_phoneme)

    # Always generate verified deterministic exercises first (contains real minimal pairs & words)
    base_exercises = _build_algorithmic_exercises(
        target_phoneme=target_phoneme,
        observed_phoneme=observed_phoneme,
        struggle_words=struggles,
        levels=req_levels,
        language=lang,
        exclude_titles=exclude_titles,
    )

    # For levels 4 & 5, try enriching with natural LLM sentences validated against the target phoneme
    llm_levels = [l for l in req_levels if l in (4, 5)]
    if config.GEMINI_API_KEY and llm_levels and lang == "en":
        verified_words = [
            item["word"] for item in find_words_with_phoneme(target_phoneme, limit=12)
        ]
        candidate_words = list(dict.fromkeys(struggles + verified_words))[:10]
        prompt = (
            f"Create natural English speech practice sentences for a learner practicing the /{target_phoneme}/ ({info['sound_label']}) sound"
            + (f" (often substituted with /{observed_phoneme}/)" if observed_phoneme else "")
            + f". Current mastery score: {mastery_score:.0f}%.\n"
            f"Use these target words where natural: {', '.join(candidate_words)}.\n"
            "Return ONLY a JSON array of objects, one for Level 4 (sentence practice, 2 items) and one for Level 5 (guided conversation response, 1 item), each with keys:\n"
            '{"level": 4 or 5, "title": "short title", "prompt": "1 encouraging coaching sentence", "target_text": "natural sentence rich in target phoneme", "focus_words": ["word1", "word2"]}'
        )

        client = genai.Client(api_key=config.GEMINI_API_KEY)
        for model_name in list(dict.fromkeys(["gemini-3.1-flash-lite", config.GEMINI_MODEL])):
            try:
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        max_output_tokens=700,
                    ),
                )
                raw = re.sub(r"^```(?:json)?|```$", "", (resp.text or "").strip(), flags=re.MULTILINE).strip()
                items = json.loads(raw)
                if isinstance(items, list):
                    validated_llm = []
                    for it in items:
                        lvl = int(it.get("level", 4))
                        if lvl not in llm_levels:
                            continue
                        if _validate_exercise_item(it, target_phoneme, lang):
                            ex_type, level_name = LEVEL_META[lvl]
                            validated_llm.append(
                                {
                                    "level": lvl,
                                    "level_name": level_name,
                                    "exercise_type": ex_type,
                                    "title": str(it.get("title", f"{info['sound_label']} Practice"))[:80],
                                    "prompt": str(it.get("prompt", "Speak smoothly and clearly.")),
                                    "target_text": str(it["target_text"]).strip(),
                                    "phonetic_guide": f"Target sound: /{target_phoneme}/",
                                    "articulation_cues": f"{info['tongue_placement']} {info['airflow']}",
                                    "focus_words": [
                                        clean_word(w)
                                        for w in (it.get("focus_words") or candidate_words[:3])
                                        if clean_word(w)
                                    ],
                                    "contrast_pair": None,
                                }
                            )
                    if validated_llm:
                        # Replace base level 4/5 items with validated LLM items
                        replaced_levels = {x["level"] for x in validated_llm}
                        base_exercises = [
                            x for x in base_exercises if x["level"] not in replaced_levels
                        ] + validated_llm
                        base_exercises.sort(key=lambda x: x["level"])
                break
            except Exception as e:
                logger.warning("LLM personalized exercise enrichment skipped (%s): %s", model_name, e)

    return {
        "target_phoneme": target_phoneme,
        "observed_phoneme": observed_phoneme,
        "sound_label": info["sound_label"],
        "friendly_name": info["friendly_name"],
        "articulation_guide": info,
        "language": lang,
        "exercises": base_exercises,
    }
