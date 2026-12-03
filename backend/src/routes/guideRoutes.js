const express = require("express");
const {
  assessIndependentWord,
  getPersonalizedWordRecommendations,
  getSavedWords,
  lookupWord,
  removeSavedWord,
  saveWordForPractice,
} = require("../controllers/guideController");
const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/upload");

const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Optional auth middleware for public dictionary lookup so signed-in users get `isSaved` status
// while Guest Demo sessions can still query the 134,000-word CMU dictionary live.
const optionalProtect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      if (token && token !== "demo-session-token") {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || "speechtherapysecretkey2024");
        req.user = await User.findById(decoded.id).select("-passwordHash");
      }
    }
  } catch {
    req.user = null;
  }
  next();
};

const router = express.Router();

router.get("/lookup", optionalProtect, lookupWord);
router.use(protect);
router.get("/recommendations", getPersonalizedWordRecommendations);
router.post("/assess", upload.single("audio"), assessIndependentWord);
router.get("/saved", getSavedWords);
router.post("/saved", saveWordForPractice);
router.delete("/saved/:id", removeSavedWord);

module.exports = router;
