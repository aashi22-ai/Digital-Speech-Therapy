const express = require("express");
const {
  getMySpeechInsights,
  generateExercisesForDifficulty,
  submitPersonalizedAttempt,
  assessCustomSpeech,
} = require("../controllers/insightsController");
const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/upload");

const router = express.Router();

router.use(protect);
router.get("/", getMySpeechInsights);
router.post("/generate", generateExercisesForDifficulty);
router.post("/assess", upload.single("audio"), assessCustomSpeech);
router.post(
  "/practice/:personalizedExerciseId/attempt",
  upload.single("audio"),
  submitPersonalizedAttempt
);

module.exports = router;
