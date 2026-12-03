const express = require("express");
const {
  getExercises,
  getExerciseById,
  getCategories,
  getLanguages,
  getReferenceAudio,
  getAdminOverview,
  getAdminExercises,
  lookupIpaSuggestion,
  getSimilarWords,
  assessPracticeWord,
  getHindiSimilarWords,
  assessHindiSimilarWord,
  createExercise,
  updateExercise,
  togglePublishExercise,
  deleteExercise,
} = require("../controllers/exerciseController");
const { protect } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const { referenceUpload } = require("../middleware/referenceUpload");
const upload = require("../middleware/upload");

const router = express.Router();

// Public non-private curriculum reference audio stream (filename-sanitized to reference-audio dir only)
router.get("/reference-audio/:filename", getReferenceAudio);

router.use(protect);

// Static sub-paths must be registered before the dynamic /:id route.
router.get("/categories", getCategories);
router.get("/languages", getLanguages);
router.get("/similar-words", getSimilarWords);
router.post("/similar-words", getSimilarWords);
router.post("/assess-word", upload.single("audio"), assessPracticeWord);
router.get("/hindi-similar-words", getHindiSimilarWords);
router.post("/hindi-similar-words", getHindiSimilarWords);
router.post("/assess-hindi-word", upload.single("audio"), assessHindiSimilarWord);

// Admin-only management & overview routes
router.get("/admin/overview", requireAdmin, getAdminOverview);
router.get("/admin/all", requireAdmin, getAdminExercises);
router.get("/admin/lookup-ipa", requireAdmin, lookupIpaSuggestion);

router.get("/", getExercises);
router.get("/:id", getExerciseById);

router.post("/", requireAdmin, referenceUpload.single("referenceAudioFile"), createExercise);
router.put("/:id", requireAdmin, referenceUpload.single("referenceAudioFile"), updateExercise);
router.patch("/:id/publish", requireAdmin, togglePublishExercise);
router.delete("/:id", requireAdmin, deleteExercise);

module.exports = router;
