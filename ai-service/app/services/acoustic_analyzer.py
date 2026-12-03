import logging
from typing import Dict

import av
import numpy as np

logger = logging.getLogger(__name__)


def analyze_audio_signal(file_path: str) -> Dict[str, object]:
    """
    Decodes an audio recording (.webm, .ogg, .mp3, .wav, .m4a) into mono PCM
    and extracts real acoustic quality indicators: duration, RMS loudness,
    adaptive SNR (dB), silence ratio, and noise flag.
    """
    try:
        chunks = []
        sample_rate = 16000
        with av.open(file_path) as container:
            audio_streams = [s for s in container.streams if s.type == "audio"]
            if not audio_streams:
                return {
                    "readable": False,
                    "duration_sec": 0.0,
                    "rms": 0.0,
                    "snr_db": 0.0,
                    "speech_ratio": 0.0,
                    "is_silent": True,
                    "is_noisy": False,
                    "acoustic_quality": 0.0,
                    "issue": "No audio track found in recording.",
                }

            resampler = av.AudioResampler(format="flt", layout="mono", rate=sample_rate)
            for frame in container.decode(audio_streams[0]):
                resampled = resampler.resample(frame)
                for r_frame in (resampled if isinstance(resampled, list) else [resampled]):
                    if r_frame is None:
                        continue
                    arr = r_frame.to_ndarray()
                    chunks.append(arr.reshape(-1))

        if not chunks:
            return {
                "readable": True,
                "duration_sec": 0.0,
                "rms": 0.0,
                "snr_db": 0.0,
                "speech_ratio": 0.0,
                "is_silent": True,
                "is_noisy": False,
                "acoustic_quality": 0.0,
                "issue": "Audio recording was empty.",
            }

        samples = np.concatenate(chunks).astype(np.float32)
        duration_sec = float(len(samples) / sample_rate)
        if duration_sec < 0.15:
            return {
                "readable": True,
                "duration_sec": round(duration_sec, 2),
                "rms": 0.0,
                "snr_db": 0.0,
                "speech_ratio": 0.0,
                "is_silent": True,
                "is_noisy": False,
                "acoustic_quality": 0.1,
                "issue": "Recording was too short to assess.",
            }

        rms = float(np.sqrt(np.mean(samples ** 2)))
        peak = float(np.max(np.abs(samples)))

        # Frame-level energy analysis (30ms windows)
        frame_len = int(0.03 * sample_rate)
        num_frames = max(1, len(samples) // frame_len)
        trimmed = samples[: num_frames * frame_len].reshape(num_frames, frame_len)
        frame_rms = np.sqrt(np.mean(trimmed ** 2, axis=1))

        noise_floor = float(np.percentile(frame_rms, 20)) + 1e-6
        speech_peak = float(np.percentile(frame_rms, 90)) + 1e-6
        snr_db = float(20.0 * np.log10(speech_peak / noise_floor))

        active_thresh = max(0.008, noise_floor * 2.1)
        speech_frames = int(np.sum(frame_rms > active_thresh))
        speech_ratio = float(speech_frames / num_frames)

        is_silent = rms < 0.004 or peak < 0.015
        # High persistent noise floor relative to speech peaks -> noisy microphone
        is_noisy = (not is_silent) and (snr_db < 6.5 and noise_floor > 0.02)

        if is_silent:
            quality = 0.05
            issue = "No audible speech signal detected."
        elif is_noisy:
            quality = 0.35
            issue = "High background microphone noise detected; assessment may be uncertain."
        else:
            # Map SNR 6..25 dB and healthy speech_ratio into 0.65..0.98
            snr_norm = min(1.0, max(0.0, (snr_db - 6.0) / 18.0))
            ratio_norm = min(1.0, speech_ratio / 0.35)
            quality = round(0.55 + 0.30 * snr_norm + 0.13 * ratio_norm, 3)
            issue = ""

        return {
            "readable": True,
            "duration_sec": round(duration_sec, 2),
            "rms": round(rms, 5),
            "snr_db": round(snr_db, 2),
            "speech_ratio": round(speech_ratio, 3),
            "is_silent": is_silent,
            "is_noisy": is_noisy,
            "acoustic_quality": quality,
            "issue": issue,
        }
    except Exception as e:
        logger.warning("Acoustic signal decoding warning (%s): %s", file_path, e)
        return {
            "readable": False,
            "duration_sec": 0.0,
            "rms": 0.0,
            "snr_db": 0.0,
            "speech_ratio": 0.0,
            "is_silent": False,
            "is_noisy": False,
            "acoustic_quality": 0.5,
            "issue": "",
        }
