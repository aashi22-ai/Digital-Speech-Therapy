import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  Shield,
  AlertCircle,
  CheckCircle,
  Search,
  Edit3,
  Eye,
  EyeOff,
  Users,
  BookOpen,
  FileCheck,
  FileEdit,
  Flame,
  Upload,
  Sparkles,
  X,
  Volume2,
  RotateCcw,
} from "lucide-react";
import api from "../services/api";
import {
  getAdminOverview,
  getAdminExercises,
  lookupAdminIpa,
  createExercise,
  updateExercise,
  togglePublishExercise,
  deleteExercise,
} from "../services/exerciseService";
import DuoSidebar from "../components/common/DuoSidebar";
import DuoHeader from "../components/common/DuoHeader";
import { speakText } from "../utils/tts";

const CATEGORY_OPTIONS = [
  { value: "general-speech", label: "General Speech" },
  { value: "pronunciation", label: "Pronunciation" },
  { value: "articulation", label: "Articulation" },
  { value: "fluency", label: "Fluency" },
  { value: "phonetics", label: "Phonetics" },
  { value: "vocabulary", label: "Vocabulary" },
  { value: "sentence-practice", label: "Sentence Practice" },
  { value: "greetings", label: "Greetings" },
  { value: "introductions", label: "Introductions" },
  { value: "cafe-dining", label: "Cafe & Dining" },
  { value: "directions", label: "Directions" },
  { value: "conversation", label: "Conversation" },
  { value: "tongue-twisters", label: "Tongue Twisters" },
];

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English (EN)" },
  { value: "es", label: "Spanish (ES)" },
  { value: "fr", label: "French (FR)" },
  { value: "de", label: "German (DE)" },
  { value: "hi", label: "Hindi (HI)" },
  { value: "it", label: "Italian (IT)" },
  { value: "ja", label: "Japanese (JA)" },
];

const TYPE_OPTIONS = [
  { value: "sentence", label: "Sentence" },
  { value: "word", label: "Word" },
  { value: "paragraph", label: "Paragraph" },
  { value: "dialogue", label: "Dialogue" },
];

const emptyForm = {
  title: "",
  difficulty: "beginner",
  category: "pronunciation",
  language: "en",
  type: "sentence",
  targetText: "",
  description: "",
  ipaTranscription: "",
  referenceAudio: "",
  referenceAudioFile: null,
  status: "published",
};

const formatCategoryLabel = (cat = "") => {
  const found = CATEGORY_OPTIONS.find((opt) => opt.value === cat);
  if (found) return found.label;
  return cat
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const formatDate = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
};

const resolveAudioSrc = (url) => {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  const base = api.defaults.baseURL || "/api";
  if (base.startsWith("http")) {
    const origin = base.replace(/\/api\/?$/, "");
    return `${origin}${url.startsWith("/") ? url : `/${url}`}`;
  }
  return url;
};

export default function AdminPage() {
  const [overview, setOverview] = useState({
    totalExercises: 0,
    publishedExercises: 0,
    draftExercises: 0,
    totalUsers: 0,
    totalAttempts: 0,
    mostPracticed: [],
  });
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [ipaLookupNote, setIpaLookupNote] = useState("");
  const [lookingUpIpa, setLookingUpIpa] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterDifficulty, setFilterDifficulty] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterLanguage, setFilterLanguage] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const [editingExercise, setEditingExercise] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editIpaNote, setEditIpaNote] = useState("");
  const [lookingUpEditIpa, setLookingUpEditIpa] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewData, exerciseData] = await Promise.all([
        getAdminOverview(),
        getAdminExercises({
          difficulty: filterDifficulty,
          category: filterCategory,
          language: filterLanguage,
          status: filterStatus,
          search: searchTerm.trim(),
        }),
      ]);
      setOverview(overviewData);
      setExercises(exerciseData);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load curriculum administration data.");
    } finally {
      setLoading(false);
    }
  }, [filterDifficulty, filterCategory, filterLanguage, filterStatus, searchTerm]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDashboard();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  const availableFilterCategories = useMemo(() => {
    const map = new Map(CATEGORY_OPTIONS.map((c) => [c.value, c.label]));
    exercises.forEach((ex) => {
      if (ex.category && !map.has(ex.category)) {
        map.set(ex.category, formatCategoryLabel(ex.category));
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [exercises]);

  const handleFormChange = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleLookupIpa = async (isEdit = false) => {
    const target = isEdit ? editForm : form;
    if (!target?.targetText?.trim()) {
      const msg = "Enter a target speech phrase first before looking up IPA.";
      isEdit ? setEditIpaNote(msg) : setIpaLookupNote(msg);
      return;
    }

    isEdit ? setLookingUpEditIpa(true) : setLookingUpIpa(true);
    isEdit ? setEditIpaNote("") : setIpaLookupNote("");

    try {
      const result = await lookupAdminIpa(target.targetText.trim(), target.language || "en");
      if (result.available && result.ipa) {
        if (isEdit) {
          setEditForm((prev) => ({ ...prev, ipaTranscription: result.ipa }));
          setEditIpaNote(`Dictionary-verified IPA applied (${result.source || "CMUdict"}).`);
        } else {
          setForm((prev) => ({ ...prev, ipaTranscription: result.ipa }));
          setIpaLookupNote(`Dictionary-verified IPA applied (${result.source || "CMUdict"}).`);
        }
      } else {
        const note = result.message || "Verified IPA unavailable for this phrase.";
        isEdit ? setEditIpaNote(note) : setIpaLookupNote(note);
      }
    } catch {
      const msg = "Dictionary lookup is currently unavailable.";
      isEdit ? setEditIpaNote(msg) : setIpaLookupNote(msg);
    } finally {
      isEdit ? setLookingUpEditIpa(false) : setLookingUpIpa(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!form.title.trim()) {
      setError("Exercise Title is required.");
      return;
    }
    if (!form.targetText.trim()) {
      setError("Target Speech Phrase is required.");
      return;
    }

    setCreating(true);
    try {
      const created = await createExercise({
        title: form.title.trim(),
        difficulty: form.difficulty,
        category: form.category.trim() || "general-speech",
        language: form.language,
        type: form.type,
        targetText: form.targetText.trim(),
        description: form.description.trim(),
        ipaTranscription: form.ipaTranscription.trim(),
        referenceAudio: form.referenceAudioFile ? "" : form.referenceAudio.trim(),
        referenceAudioFile: form.referenceAudioFile || undefined,
        status: form.status,
      });

      setSuccess(
        `Exercise "${created.title}" created as ${
          created.status === "draft" ? "Draft (hidden from users)" : "Published (live for users)"
        }.`
      );
      setForm(emptyForm);
      setIpaLookupNote("");
      await loadDashboard();
    } catch (err) {
      const apiMsg = err.response?.data?.message;
      if (err.response?.status === 403 || apiMsg === "Admin access required") {
        setError(
          "Admin access required. Your browser session appears to have switched to a non-admin or guest account (e.g. in another tab). Please sign back in with your admin account (admin@gmail.com)."
        );
      } else {
        setError(apiMsg || "Could not create exercise.");
      }
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (ex) => {
    setError("");
    setSuccess("");
    setEditIpaNote("");
    setEditingExercise(ex);
    setEditForm({
      title: ex.title || "",
      difficulty: ex.difficulty || "beginner",
      category: ex.category || "general-speech",
      language: ex.language || "en",
      type: ex.type || "sentence",
      targetText: ex.targetText || "",
      description: ex.description || "",
      ipaTranscription: ex.ipaTranscription || ex.phonetic || "",
      referenceAudio: ex.referenceAudio || "",
      referenceAudioFile: null,
      clearReferenceAudio: false,
      status: ex.status || "published",
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingExercise || !editForm) return;
    setError("");
    setSuccess("");

    if (!editForm.title.trim() || !editForm.targetText.trim()) {
      setError("Exercise title and target speech phrase cannot be empty.");
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await updateExercise(editingExercise._id, {
        title: editForm.title.trim(),
        difficulty: editForm.difficulty,
        category: editForm.category,
        language: editForm.language,
        type: editForm.type,
        targetText: editForm.targetText.trim(),
        description: editForm.description.trim(),
        ipaTranscription: editForm.ipaTranscription.trim(),
        referenceAudio: editForm.referenceAudioFile ? undefined : editForm.referenceAudio.trim(),
        referenceAudioFile: editForm.referenceAudioFile || undefined,
        clearReferenceAudio: editForm.clearReferenceAudio ? "true" : undefined,
        status: editForm.status,
      });

      setSuccess(`Updated "${updated.title}" successfully.`);
      setEditingExercise(null);
      setEditForm(null);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update exercise.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePublish = async (ex) => {
    setError("");
    setSuccess("");
    const nextStatus = (ex.status || "published") === "published" ? "draft" : "published";
    setTogglingId(ex._id);
    try {
      const updated = await togglePublishExercise(ex._id, nextStatus);
      setSuccess(
        `"${updated.title}" is now ${
          updated.status === "published" ? "Published and visible to users." : "moved to Draft."
        }`
      );
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || "Could not change exercise publish state.");
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    setSuccess("");
    try {
      await deleteExercise(deleteTarget._id);
      setSuccess(`Deleted exercise "${deleteTarget.title}" cleanly.`);
      setDeleteTarget(null);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete exercise.");
    } finally {
      setDeleting(false);
    }
  };

  const resetFilters = () => {
    setSearchTerm("");
    setFilterDifficulty("");
    setFilterCategory("");
    setFilterLanguage("");
    setFilterStatus("");
  };

  return (
    <div className="min-h-screen bg-white flex flex-col md:flex-row select-none">
      <DuoSidebar />

      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        <DuoHeader />

        <main className="max-w-5xl mx-auto w-full px-4 py-6 space-y-6">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-red-500 to-rose-600 rounded-3xl p-6 text-white shadow-md flex items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-white/85">
                Administration
              </span>
              <h1 className="text-2xl sm:text-3xl font-black">Speech Curriculum Admin</h1>
              <p className="text-xs sm:text-sm font-bold text-white/90">
                Create, edit, publish, and curate structured speech therapy exercises across languages.
              </p>
            </div>
            <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center shrink-0">
              <Shield className="w-8 h-8 text-white" />
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border-2 border-red-200 text-duo-red text-xs font-bold p-3.5 rounded-2xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="bg-emerald-50 border-2 border-emerald-200 text-emerald-900 text-xs font-bold p-3.5 rounded-2xl flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* A. Dashboard Overview */}
          <section className="space-y-4">
            <h2 className="text-sm font-black uppercase text-duo-neutral tracking-wider">
              Dashboard Overview
            </h2>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border-2 border-duo-gray rounded-3xl p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase text-duo-neutral">
                    Total Exercises
                  </span>
                  <BookOpen className="w-4 h-4 text-duo-blue" />
                </div>
                <p className="text-2xl font-black text-duo-dark">{overview.totalExercises}</p>
              </div>

              <div className="bg-white border-2 border-duo-gray rounded-3xl p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase text-duo-neutral">
                    Published
                  </span>
                  <FileCheck className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-2xl font-black text-emerald-700">{overview.publishedExercises}</p>
              </div>

              <div className="bg-white border-2 border-duo-gray rounded-3xl p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase text-duo-neutral">
                    Drafts
                  </span>
                  <FileEdit className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-2xl font-black text-amber-600">{overview.draftExercises}</p>
              </div>

              <div className="bg-white border-2 border-duo-gray rounded-3xl p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase text-duo-neutral">
                    Registered Users
                  </span>
                  <Users className="w-4 h-4 text-duo-purple" />
                </div>
                <p className="text-2xl font-black text-duo-dark">{overview.totalUsers}</p>
              </div>
            </div>

            {/* Most Practiced Exercises */}
            <div className="bg-slate-50 border-2 border-duo-gray rounded-3xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-duo-orange" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-duo-dark">
                    Most Practised Exercises
                  </h3>
                </div>
                <span className="text-[11px] font-bold text-duo-neutral">
                  {overview.totalAttempts} total curriculum attempts
                </span>
              </div>

              {overview.mostPracticed?.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                  {overview.mostPracticed.map((item, idx) => (
                    <div
                      key={String(item.exerciseId)}
                      className="bg-white border border-duo-gray rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-black text-duo-dark truncate">
                          #{idx + 1} {item.title}
                        </p>
                        <p className="text-[11px] font-bold text-duo-neutral truncate">
                          {formatCategoryLabel(item.category)} · {item.difficulty} ·{" "}
                          {String(item.language || "en").toUpperCase()}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] font-black bg-amber-100 text-amber-800 px-2.5 py-1 rounded-xl">
                        {item.attemptCount}x
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-medium text-duo-neutral">
                  Practice frequency metrics will appear here once learners submit attempts.
                </p>
              )}
            </div>
          </section>

          {/* B. Add New Speech Exercise */}
          <form
            onSubmit={handleCreate}
            className="bg-white border-2 border-duo-gray rounded-3xl p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-duo-dark uppercase tracking-wider flex items-center gap-2">
                <Plus className="w-5 h-5 text-amber-600" />
                <span>Add New Speech Exercise</span>
              </h2>
              <span className="text-[11px] font-bold text-duo-neutral">
                Fields marked * are required
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="md:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Exercise Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={handleFormChange("title")}
                  placeholder="e.g. Voiceless TH Clarity Drill"
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-yellow-dark"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Difficulty Level
                </label>
                <select
                  value={form.difficulty}
                  onChange={handleFormChange("difficulty")}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Category
                </label>
                <select
                  value={form.category}
                  onChange={handleFormChange("category")}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Language
                </label>
                <select
                  value={form.language}
                  onChange={handleFormChange("language")}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                    Type
                  </label>
                  <select
                    value={form.type}
                    onChange={handleFormChange("type")}
                    className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                  >
                    {TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={handleFormChange("status")}
                    className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft (Unpublished)</option>
                  </select>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Target Speech Phrase *
                </label>
                <textarea
                  value={form.targetText}
                  onChange={handleFormChange("targetText")}
                  rows={2}
                  placeholder="The exact word, sentence, or phrase the learner must pronounce..."
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Description / Articulation Instructions
                </label>
                <textarea
                  value={form.description}
                  onChange={handleFormChange("description")}
                  rows={2}
                  placeholder="Optional guidance for tongue placement, airflow, pacing, or context..."
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-medium text-duo-dark focus:outline-none focus:border-duo-blue"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-black uppercase text-duo-neutral">
                    Target IPA Transcription (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleLookupIpa(false)}
                    disabled={lookingUpIpa}
                    className="text-[11px] font-black text-duo-blue hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{lookingUpIpa ? "Checking..." : "Lookup Verified IPA"}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={form.ipaTranscription}
                  onChange={handleFormChange("ipaTranscription")}
                  placeholder="e.g. /θɹiː/"
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                />
                {ipaLookupNote && (
                  <p className="text-[11px] font-bold text-duo-neutral mt-1">{ipaLookupNote}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Reference Audio (Optional)
                </label>
                <div className="space-y-2">
                  <label className="flex items-center justify-between gap-2 bg-slate-50 border-2 border-dashed border-duo-gray hover:border-duo-blue rounded-2xl p-2.5 cursor-pointer transition">
                    <span className="flex items-center gap-2 text-xs font-bold text-duo-dark truncate">
                      <Upload className="w-4 h-4 text-duo-blue shrink-0" />
                      <span className="truncate">
                        {form.referenceAudioFile
                          ? form.referenceAudioFile.name
                          : "Upload audio clip (.mp3, .wav, .ogg, .webm)"}
                      </span>
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setForm((prev) => ({
                          ...prev,
                          referenceAudioFile: file,
                          referenceAudio: file ? "" : prev.referenceAudio,
                        }));
                      }}
                    />
                    {form.referenceAudioFile && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          setForm((prev) => ({ ...prev, referenceAudioFile: null }));
                        }}
                        className="text-slate-400 hover:text-duo-red p-1"
                        title="Clear selected file"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </label>
                  {!form.referenceAudioFile && (
                    <input
                      type="url"
                      value={form.referenceAudio}
                      onChange={handleFormChange("referenceAudio")}
                      placeholder="Or paste an https:// audio URL (optional)"
                      className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl px-3 py-2 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                    />
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full btn-duo-yellow text-slate-900 font-black text-sm py-3.5"
            >
              {creating ? "ADDING EXERCISE..." : "ADD EXERCISE"}
            </button>
          </form>

          {/* C. Manage Existing Exercises */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase text-duo-neutral tracking-wider">
                Manage Existing Exercises ({exercises.length})
              </h2>
              {(searchTerm || filterDifficulty || filterCategory || filterLanguage || filterStatus) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-black text-duo-blue hover:underline flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>

            {/* Search & Filters */}
            <div className="bg-slate-50 border-2 border-duo-gray rounded-3xl p-4 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search title, target phrase, or description..."
                  className="w-full bg-white border-2 border-duo-gray rounded-2xl pl-10 pr-3 py-2.5 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <select
                  value={filterDifficulty}
                  onChange={(e) => setFilterDifficulty(e.target.value)}
                  className="bg-white border-2 border-duo-gray rounded-2xl px-3 py-2 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  <option value="">All Difficulties</option>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>

                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="bg-white border-2 border-duo-gray rounded-2xl px-3 py-2 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  <option value="">All Categories</option>
                  {availableFilterCategories.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  value={filterLanguage}
                  onChange={(e) => setFilterLanguage(e.target.value)}
                  className="bg-white border-2 border-duo-gray rounded-2xl px-3 py-2 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  <option value="">All Languages</option>
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="bg-white border-2 border-duo-gray rounded-2xl px-3 py-2 text-xs font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                >
                  <option value="">All Status</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>

            {/* Exercise Cards List */}
            {loading ? (
              <div className="bg-white border-2 border-duo-gray rounded-3xl p-8 text-center text-xs font-bold text-duo-neutral">
                Loading curriculum exercises...
              </div>
            ) : exercises.length === 0 ? (
              <div className="bg-white border-2 border-duo-gray rounded-3xl p-8 text-center space-y-2">
                <p className="text-sm font-black text-duo-dark">No exercises match these filters</p>
                <p className="text-xs font-medium text-duo-neutral">
                  Try clearing search or filter criteria, or add a new speech exercise above.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {exercises.map((ex) => {
                  const isPublished = (ex.status || "published") === "published";
                  return (
                    <div
                      key={ex._id}
                      className="bg-white border-2 border-duo-gray rounded-3xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-black text-duo-dark">{ex.title}</h3>
                          <span
                            className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                              isPublished
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {isPublished ? "Published" : "Draft"}
                          </span>
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            {ex.difficulty}
                          </span>
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-blue-50 text-duo-blue">
                            {formatCategoryLabel(ex.category)}
                          </span>
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-purple-50 text-duo-purple">
                            {String(ex.language || "en").toUpperCase()}
                          </span>
                        </div>

                        <p className="text-sm font-bold text-slate-800">"{ex.targetText}"</p>

                        {ex.description && (
                          <p className="text-xs font-medium text-duo-neutral">{ex.description}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-slate-500 pt-0.5">
                          {(ex.ipaTranscription || ex.phonetic) && (
                            <span className="text-duo-blue font-black">
                              IPA / Phonetic: {ex.ipaTranscription || ex.phonetic}
                            </span>
                          )}
                          <span>Attempts: {ex.attemptCount || 0}</span>
                          <span>Created: {formatDate(ex.createdAt)}</span>
                        </div>

                        {ex.referenceAudio && (
                          <div className="pt-1.5 flex items-center gap-2">
                            <Volume2 className="w-3.5 h-3.5 text-duo-blue shrink-0" />
                            <audio
                              controls
                              preload="none"
                              src={resolveAudioSrc(ex.referenceAudio)}
                              className="h-8 max-w-xs"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (ex.referenceAudio) {
                              const audio = new Audio(resolveAudioSrc(ex.referenceAudio));
                              audio.play().catch(() =>
                                speakText(ex.targetText, ex.language || "en", false)
                              );
                            } else {
                              speakText(ex.targetText, ex.language || "en", false);
                            }
                          }}
                          className="px-3 py-2 rounded-2xl border-2 border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-black text-duo-blue flex items-center gap-1.5 transition"
                          title="Listen to pronunciation"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Listen</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleTogglePublish(ex)}
                          disabled={togglingId === ex._id}
                          className={`px-3 py-2 rounded-2xl border-2 text-xs font-black flex items-center gap-1.5 transition ${
                            isPublished
                              ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          }`}
                          title={isPublished ? "Unpublish to draft" : "Publish exercise"}
                        >
                          {isPublished ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Unpublish</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Publish</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(ex)}
                          className="px-3 py-2 rounded-2xl border-2 border-duo-gray bg-slate-50 hover:bg-slate-100 text-xs font-black text-duo-dark flex items-center gap-1.5 transition"
                          title="Edit exercise"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ex)}
                          className="px-3 py-2 rounded-2xl border-2 border-red-200 bg-red-50 hover:bg-red-100 text-xs font-black text-duo-red flex items-center gap-1.5 transition"
                          title="Delete exercise"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Edit Modal */}
      {editingExercise && editForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border-2 border-duo-gray rounded-3xl w-full max-w-2xl p-6 space-y-4 shadow-xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-duo-dark">Edit Exercise</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingExercise(null);
                  setEditForm(null);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-duo-dark hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Exercise Title *
                </label>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark focus:outline-none focus:border-duo-blue"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Difficulty
                </label>
                <select
                  value={editForm.difficulty}
                  onChange={(e) => setEditForm((p) => ({ ...p, difficulty: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Category
                </label>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!CATEGORY_OPTIONS.some((c) => c.value === editForm.category) && (
                    <option value={editForm.category}>{formatCategoryLabel(editForm.category)}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Language
                </label>
                <select
                  value={editForm.language}
                  onChange={(e) => setEditForm((p) => ({ ...p, language: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Status
                </label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Target Speech Phrase *
                </label>
                <textarea
                  rows={2}
                  value={editForm.targetText}
                  onChange={(e) => setEditForm((p) => ({ ...p, targetText: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black uppercase text-duo-neutral mb-1">
                  Description / Instructions
                </label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-medium text-duo-dark"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-black uppercase text-duo-neutral">
                    IPA Transcription
                  </label>
                  <button
                    type="button"
                    onClick={() => handleLookupIpa(true)}
                    disabled={lookingUpEditIpa}
                    className="text-[11px] font-black text-duo-blue hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{lookingUpEditIpa ? "Checking..." : "Lookup Verified IPA"}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={editForm.ipaTranscription}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, ipaTranscription: e.target.value }))
                  }
                  className="w-full bg-slate-50 border-2 border-duo-gray rounded-2xl p-3 text-sm font-bold text-duo-dark"
                />
                {editIpaNote && (
                  <p className="text-[11px] font-bold text-duo-neutral mt-1">{editIpaNote}</p>
                )}
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-black uppercase text-duo-neutral">
                  Reference Audio
                </label>
                {editForm.referenceAudio && !editForm.clearReferenceAudio && (
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-duo-gray rounded-2xl p-2.5">
                    <audio
                      controls
                      preload="none"
                      src={resolveAudioSrc(editForm.referenceAudio)}
                      className="h-8 max-w-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditForm((p) => ({
                          ...p,
                          clearReferenceAudio: true,
                          referenceAudio: "",
                        }))
                      }
                      className="text-xs font-black text-duo-red hover:underline px-2"
                    >
                      Remove audio
                    </button>
                  </div>
                )}
                <label className="flex items-center gap-2 bg-slate-50 border-2 border-dashed border-duo-gray hover:border-duo-blue rounded-2xl p-2.5 cursor-pointer">
                  <Upload className="w-4 h-4 text-duo-blue shrink-0" />
                  <span className="text-xs font-bold text-duo-dark truncate">
                    {editForm.referenceAudioFile
                      ? editForm.referenceAudioFile.name
                      : "Upload new audio file (optional)"}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setEditForm((p) => ({
                        ...p,
                        referenceAudioFile: file,
                        clearReferenceAudio: false,
                      }));
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingExercise(null);
                  setEditForm(null);
                }}
                className="px-4 py-2.5 rounded-2xl border-2 border-duo-gray text-xs font-black text-duo-dark hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="btn-duo-yellow text-slate-900 font-black text-xs px-5 py-2.5"
              >
                {savingEdit ? "SAVING..." : "SAVE CHANGES"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-duo-gray rounded-3xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-black text-duo-dark">Delete Exercise?</h3>
            <p className="text-xs font-medium text-slate-600 leading-relaxed">
              Are you sure you want to permanently remove{" "}
              <span className="font-black text-duo-dark">"{deleteTarget.title}"</span> from the
              curriculum? Existing user attempt history will remain safely intact.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2.5 rounded-2xl border-2 border-duo-gray text-xs font-black text-duo-dark hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2.5 rounded-2xl bg-duo-red text-white text-xs font-black hover:opacity-90"
              >
                {deleting ? "DELETING..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
