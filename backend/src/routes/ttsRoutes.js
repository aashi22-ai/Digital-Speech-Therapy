const express = require("express");
const axios = require("axios");

const router = express.Router();

// Simple in-memory cache so repeated Listen / Slow clicks respond instantly
const ttsCache = new Map();
const MAX_CACHE_ENTRIES = 150;

const ALLOWED_LANGS = {
  en: "en",
  "en-us": "en",
  "en-gb": "en",
  es: "es",
  "es-es": "es",
  fr: "fr",
  "fr-fr": "fr",
  de: "de",
  "de-de": "de",
  hi: "hi",
  "hi-in": "hi",
  it: "it",
  ja: "ja",
};

function splitIntoChunks(text, maxLen = 180) {
  const words = text.trim().split(/\s+/);
  const chunks = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxLen) {
      current += " " + word;
    } else {
      chunks.push(current);
      current = word;
    }
  }
  if (current) chunks.push(current);

  // Guard against a single very long token
  const safeChunks = [];
  for (const chunk of chunks) {
    if (chunk.length <= maxLen) {
      safeChunks.push(chunk);
    } else {
      for (let i = 0; i < chunk.length; i += maxLen) {
        safeChunks.push(chunk.slice(i, i + maxLen));
      }
    }
  }
  return safeChunks;
}

// GET /api/tts?text=...&lang=hi&slow=false
router.get("/", async (req, res) => {
  const rawText = (req.query.text || "").toString().trim();
  const rawLang = (req.query.lang || "en").toString().toLowerCase().trim();
  const slow = req.query.slow === "true" || req.query.slow === "1";

  if (!rawText) {
    return res.status(400).json({ message: "Query parameter 'text' is required" });
  }

  const text = rawText.slice(0, 500);
  const tl = ALLOWED_LANGS[rawLang] || rawLang.split("-")[0] || "en";
  const ttsspeed = slow ? "0.24" : "1";
  const cacheKey = `${tl}:${ttsspeed}:${text}`;

  if (ttsCache.has(cacheKey)) {
    const cachedBuffer = ttsCache.get(cacheKey);
    res.set({
      "Content-Type": "audio/mpeg",
      "Content-Length": cachedBuffer.length,
      "Cache-Control": "public, max-age=86400",
    });
    return res.send(cachedBuffer);
  }

  try {
    const chunks = splitIntoChunks(text, 180);
    const buffers = [];

    for (const chunk of chunks) {
      const candidateUrls = [
        `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
          chunk
        )}&tl=${encodeURIComponent(tl)}&client=tw-ob&ttsspeed=${ttsspeed}`,
        `https://translate.googleapis.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
          chunk
        )}&tl=${encodeURIComponent(tl)}&client=gtx&ttsspeed=${ttsspeed}`,
      ];

      let fetched = null;
      for (const url of candidateUrls) {
        try {
          const response = await axios.get(url, {
            responseType: "arraybuffer",
            timeout: 4500,
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            },
          });
          const ct = String(response.headers?.["content-type"] || "").toLowerCase();
          if (ct.includes("audio") && response.data && response.data.byteLength > 100) {
            fetched = Buffer.from(response.data);
            break;
          }
        } catch {
          // Try next endpoint
        }
      }

      if (!fetched) {
        throw new Error("No valid audio stream returned from TTS upstream");
      }
      buffers.push(fetched);
    }

    const audioBuffer = Buffer.concat(buffers);

    if (ttsCache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = ttsCache.keys().next().value;
      ttsCache.delete(firstKey);
    }
    ttsCache.set(cacheKey, audioBuffer);

    res.set({
      "Content-Type": "audio/mpeg",
      "Content-Length": audioBuffer.length,
      "Cache-Control": "public, max-age=86400",
    });
    return res.send(audioBuffer);
  } catch (err) {
    console.error("TTS proxy failed:", err.message);
    return res.status(502).json({ message: "Could not synthesize speech audio" });
  }
});

module.exports = router;
