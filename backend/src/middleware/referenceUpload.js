const multer = require("multer");
const path = require("path");
const fs = require("fs");

const referenceUploadDir = path.join(__dirname, "..", "..", "uploads", "reference-audio");
if (!fs.existsSync(referenceUploadDir)) {
  fs.mkdirSync(referenceUploadDir, { recursive: true });
}

const ALLOWED_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/aac",
  "audio/x-m4a",
  "audio/m4a",
]);

const ALLOWED_EXT = new Set([".mp3", ".wav", ".webm", ".ogg", ".m4a", ".aac", ".mp4"]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, referenceUploadDir),
  filename: (req, file, cb) => {
    const rawExt = path.extname(file.originalname || "").toLowerCase();
    const safeExt = ALLOWED_EXT.has(rawExt) ? rawExt : ".mp3";
    const uniqueName = `ref-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (ALLOWED_MIME.has(file.mimetype) || ALLOWED_EXT.has(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Unsupported reference audio format. Use MP3, WAV, OGG, M4A, or WebM."));
  }
};

const referenceUpload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

module.exports = { referenceUpload, referenceUploadDir };
