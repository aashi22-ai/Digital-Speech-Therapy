import api from "./api";

const DEMO_SAVED_KEY = "duospeech_demo_saved_words";

function isDemoMode() {
  return localStorage.getItem("token") === "demo-session-token";
}

export const lookupWordGuide = (word, language = "en") =>
  api
    .get("/guide/lookup", { params: { word, language } })
    .then((res) => res.data);

export const getGuideRecommendations = (offset = 0, limit = 6, phoneme = "") => {
  if (isDemoMode()) {
    return Promise.resolve({
      hasIdentifiedDifficulties: false,
      groups: [],
      message:
        "Sign in with a registered account and complete speech recordings to unlock personalized sound-targeted word recommendations.",
    });
  }
  return api
    .get("/guide/recommendations", { params: { offset, limit, phoneme } })
    .then((res) => res.data);
};

export const assessGuideWord = (targetText, language = "en", audioBlob = null, observedTranscript = "") => {
  const formData = new FormData();
  formData.append("targetText", targetText);
  formData.append("language", language);
  if (audioBlob) {
    formData.append("audio", audioBlob, "guide-word.webm");
  }
  if (observedTranscript && observedTranscript.trim()) {
    formData.append("observedTranscript", observedTranscript.trim());
  }
  return api
    .post("/guide/assess", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    .then((res) => res.data);
};

export const getSavedWords = () => {
  if (isDemoMode()) {
    try {
      return Promise.resolve(JSON.parse(localStorage.getItem(DEMO_SAVED_KEY) || "[]"));
    } catch {
      return Promise.resolve([]);
    }
  }
  return api.get("/guide/saved").then((res) => res.data);
};

export const saveWordForPractice = (wordPayload) => {
  if (isDemoMode()) {
    const existing = JSON.parse(localStorage.getItem(DEMO_SAVED_KEY) || "[]");
    const entry = { _id: `demo-${Date.now()}`, ...wordPayload };
    const updated = [entry, ...existing.filter((x) => x.word !== wordPayload.word)];
    localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
    return Promise.resolve(entry);
  }
  return api.post("/guide/saved", wordPayload).then((res) => res.data);
};

export const removeSavedWord = (id) => {
  if (isDemoMode()) {
    const existing = JSON.parse(localStorage.getItem(DEMO_SAVED_KEY) || "[]");
    localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(existing.filter((x) => x._id !== id)));
    return Promise.resolve({ id });
  }
  return api.delete(`/guide/saved/${id}`).then((res) => res.data);
};
