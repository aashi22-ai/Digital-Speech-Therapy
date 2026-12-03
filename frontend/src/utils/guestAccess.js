export const GUEST_MAX_EXERCISES = 2;
const STORAGE_KEY = "duo_guest_used_exercises";

export const isGuestSession = () =>
  typeof window !== "undefined" && localStorage.getItem("token") === "demo-session-token";

export const getGuestUsedExerciseIds = () => {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.map(String))).slice(0, GUEST_MAX_EXERCISES);
  } catch {
    return [];
  }
};

export const isGuestExerciseAllowed = (exerciseId) => {
  if (!isGuestSession()) return true;
  if (!exerciseId) return false;
  const used = getGuestUsedExerciseIds();
  return used.includes(String(exerciseId)) || used.length < GUEST_MAX_EXERCISES;
};

export const recordGuestExerciseUsage = (exerciseId) => {
  if (!isGuestSession() || !exerciseId) return getGuestUsedExerciseIds();
  const idStr = String(exerciseId);
  const used = getGuestUsedExerciseIds();
  if (used.includes(idStr)) return used;
  if (used.length >= GUEST_MAX_EXERCISES) return used;

  const updated = [...used, idStr];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
  return updated;
};

export const isGuestLimitReached = () =>
  isGuestSession() && getGuestUsedExerciseIds().length >= GUEST_MAX_EXERCISES;
