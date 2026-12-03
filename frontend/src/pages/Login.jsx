import React, { useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, Mail, Lock, ArrowRight, Check } from "lucide-react";
import { loginUser } from "../services/authService";
import { useAuth } from "../hooks/useAuth";
import Waveform3DCanvas from "../components/auth/Waveform3DCanvas";
import { playClickSound, playSuccessSound } from "../utils/soundEffects";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REMEMBERED_EMAIL_KEY = "duospeech_remembered_email";

function BrandWaveIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="2" y="9" width="2.6" height="6" rx="1.3" fill="#4285FF" />
      <rect x="6.5" y="5" width="2.6" height="14" rx="1.3" fill="#35E5E5" />
      <rect x="11" y="2.5" width="2.6" height="19" rx="1.3" fill="#FFFFFF" />
      <rect x="15.5" y="6.5" width="2.6" height="11" rx="1.3" fill="#9B6DFF" />
      <rect x="20" y="9.5" width="2.6" height="5" rx="1.3" fill="#4285FF" />
    </svg>
  );
}

function AudioFrequencyIndicator({ label = "Analyzing voice profile..." }) {
  const bars = [0, 120, 240, 160, 80, 280];
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="inline-flex items-center gap-1 h-4">
        {bars.map((delay, i) => (
          <span
            key={i}
            className="w-1 h-3.5 rounded-full bg-white animate-voice-bar"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
      <span>{label}</span>
    </span>
  );
}

export default function Login() {
  const savedEmail =
    typeof window !== "undefined" ? localStorage.getItem(REMEMBERED_EMAIL_KEY) || "" : "";

  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(savedEmail));
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [submitPulseId, setSubmitPulseId] = useState(0);
  const [activeNavInfo, setActiveNavInfo] = useState(null);

  const mouseRef = useRef({ x: 0, y: 0 });
  const navTimeoutRef = useRef(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    return () => {
      if (navTimeoutRef.current) clearTimeout(navTimeoutRef.current);
    };
  }, []);

  const handleMouseMove = (e) => {
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -((e.clientY / window.innerHeight) * 2 - 1);
    mouseRef.current.x = nx;
    mouseRef.current.y = ny;
  };

  const validate = () => {
    const errors = {};
    if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = "Please enter a valid email address";
    }
    if (password.length < 6) {
      errors.password = "Password must be at least 6 characters";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    playClickSound();
    setServerError("");
    setShowForgotHelp(false);
    setSubmitPulseId((prev) => prev + 1);

    if (!validate()) return;

    setLoading(true);
    try {
      const trimmedEmail = email.trim();
      const { user, token } = await loginUser(trimmedEmail, password);

      if (rememberMe) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail);
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }

      setLoginSuccess(true);
      setSubmitPulseId((prev) => prev + 1);
      playSuccessSound();

      navTimeoutRef.current = setTimeout(() => {
        login(user, token);
        navigate("/dashboard");
      }, 450);
    } catch (err) {
      setServerError(
        err.response?.data?.message || "Invalid credentials. Please verify your email and password."
      );
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    playSuccessSound();
    setSubmitPulseId((prev) => prev + 1);
    setLoginSuccess(true);
    const demoUser = {
      _id: "demo-user-1",
      name: "Speech Learner",
      email: "learner@duospeech.com",
      isAdmin: false,
    };
    navTimeoutRef.current = setTimeout(() => {
      login(demoUser, "demo-session-token");
      navigate("/dashboard");
    }, 380);
  };

  const navHighlights = {
    technology: "Real-time AI voice transcription, phonetic alignment, and adaptive articulation coaching.",
    practice: "Personalized pronunciation exercises across English, Spanish, French, German, and Hindi.",
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className="font-sans-ui relative min-h-screen w-full lg:h-screen lg:overflow-hidden bg-[#070B18] text-white flex flex-col justify-between selection:bg-[#4285FF]/30 selection:text-white"
    >
      {/* Background Deep Midnight Gradients & Controlled Ambient Lighting */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(circle at 20% 28%, rgba(66, 133, 255, 0.16) 0%, transparent 45%), radial-gradient(circle at 78% 72%, rgba(155, 109, 255, 0.14) 0%, transparent 48%), linear-gradient(145deg, #070B18 0%, #0B1224 55%, #070B18 100%)",
        }}
      />
      <div className="pointer-events-none absolute -top-24 left-1/4 w-[420px] h-[420px] rounded-full bg-[#4285FF]/10 blur-[120px] animate-ambient-drift" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-[420px] h-[420px] rounded-full bg-[#9B6DFF]/10 blur-[120px] animate-ambient-drift" />

      {/* Live React Three Fiber 3D Floating Audio Waveform */}
      <Waveform3DCanvas
        mouseRef={mouseRef}
        isInputFocused={isInputFocused}
        isSubmitting={loading || loginSuccess}
        submitPulseId={submitPulseId}
      />

      {/* Minimal Top Navigation */}
      <header className="relative z-20 w-full max-w-7xl mx-auto px-6 sm:px-10 pt-6 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-white/[0.05] border border-white/[0.12] backdrop-blur-md flex items-center justify-center shadow-[0_0_24px_rgba(66,133,255,0.22)]">
            <BrandWaveIcon />
          </div>
          <div>
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white block leading-none">
              Duo Speech
            </span>
            <span className="text-[11px] font-medium text-[#A6B5CB] tracking-wide mt-0.5 block">
              AI Speech Companion
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() =>
              setActiveNavInfo((prev) => (prev === "technology" ? null : "technology"))
            }
            className="hidden sm:inline-block text-xs font-medium text-[#A6B5CB] hover:text-white transition"
          >
            Voice AI
          </button>
          <button
            type="button"
            onClick={() => setActiveNavInfo((prev) => (prev === "practice" ? null : "practice"))}
            className="hidden sm:inline-block text-xs font-medium text-[#A6B5CB] hover:text-white transition"
          >
            Programs
          </button>
          <Link
            to="/register"
            className="text-xs font-semibold px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white transition backdrop-blur-md"
          >
            Create Account
          </Link>
        </nav>
      </header>

      {/* Optional Minimal Header Info Pill */}
      {activeNavInfo && (
        <div className="relative z-20 max-w-7xl mx-auto w-full px-6 sm:px-10 pt-1">
          <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-[#0B1224]/85 border border-white/[0.12] backdrop-blur-xl text-xs text-[#A6B5CB]">
            <span className="w-2 h-2 rounded-full bg-[#35E5E5]" />
            <span>{navHighlights[activeNavInfo]}</span>
          </div>
        </div>
      )}

      {/* Main Split Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-6 sm:px-10 py-6 lg:py-0 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-12">
        {/* Left Hero Section */}
        <div className="w-full lg:w-[52%] space-y-6 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.12] backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-[#35E5E5] shadow-[0_0_8px_#35E5E5]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#35E5E5]">
              YOUR VOICE. YOUR JOURNEY.
            </span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl xl:text-[64px] font-bold tracking-[-0.03em] leading-[1.06] text-white">
            <span className="block">Speak Freely.</span>
            <span className="block bg-gradient-to-r from-[#4285FF] via-[#35E5E5] to-[#9B6DFF] bg-clip-text text-transparent">
              Grow Confidently.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[#A6B5CB] max-w-lg mx-auto lg:mx-0 font-normal leading-relaxed">
            Your personal AI-powered speech practice journey starts here.
          </p>

          {/* Subtle Acoustic Status Strip */}
          <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-6 text-xs text-[#A6B5CB]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#4285FF]" />
              <span>AI Pronunciation Analysis</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#35E5E5]" />
              <span>Real-Time Phonetic Feedback</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#9B6DFF]" />
              <span>Guided Fluency Paths</span>
            </div>
          </div>
        </div>

        {/* Right Floating Glassmorphism Authentication Panel */}
        <div className="w-full max-w-[430px] animate-panel-enter">
          <div className="relative rounded-3xl bg-[#0B1224]/70 backdrop-blur-2xl border border-white/[0.12] p-7 sm:p-8 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.85),0_0_40px_-15px_rgba(66,133,255,0.22)]">
            {/* Subtle Top Rim Highlight */}
            <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#35E5E5]/60 to-transparent" />

            <div className="space-y-1.5 mb-6">
              <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-white">
                Welcome Back
              </h2>
              <p className="text-sm text-[#A6B5CB] leading-snug">
                Continue your journey towards confident communication.
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {serverError && (
                <div className="rounded-2xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-xs font-medium text-red-200">
                  {serverError}
                </div>
              )}

              {loginSuccess && (
                <div className="rounded-2xl bg-[#35E5E5]/10 border border-[#35E5E5]/40 px-4 py-3 text-xs font-medium text-[#35E5E5] flex items-center gap-2">
                  <AudioFrequencyIndicator label="Session verified. Entering Duo Speech..." />
                </div>
              )}

              {/* Email Field */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-[#A6B5CB]"
                >
                  Email address
                </label>
                <div className="relative group">
                  <Mail className="w-4 h-4 text-[#A6B5CB]/70 group-focus-within:text-[#35E5E5] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@domain.com"
                    value={email}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => setIsInputFocused(false)}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    className="w-full rounded-xl bg-[#070B18]/75 border border-white/[0.12] pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#A6B5CB]/45 focus:outline-none focus:border-[#4285FF] focus:ring-2 focus:ring-[#4285FF]/30 transition-all"
                  />
                </div>
                {fieldErrors.email && (
                  <p className="text-xs text-rose-400 font-medium">{fieldErrors.email}</p>
                )}
              </div>

              {/* Password Field */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[#A6B5CB]"
                >
                  Password
                </label>
                <div className="relative group">
                  <Lock className="w-4 h-4 text-[#A6B5CB]/70 group-focus-within:text-[#35E5E5] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => setIsInputFocused(false)}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      }
                    }}
                    className="w-full rounded-xl bg-[#070B18]/75 border border-white/[0.12] pl-10 pr-11 py-3 text-sm text-white placeholder:text-[#A6B5CB]/45 focus:outline-none focus:border-[#4285FF] focus:ring-2 focus:ring-[#4285FF]/30 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A6B5CB]/70 hover:text-white transition p-1"
                    title={showPassword ? "Hide password" : "Show password"}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="text-xs text-rose-400 font-medium">{fieldErrors.password}</p>
                )}
              </div>

              {/* Remember Me + Forgot Password */}
              <div className="flex items-center justify-between pt-0.5 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#A6B5CB] hover:text-white transition select-none">
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center transition ${
                      rememberMe
                        ? "bg-[#4285FF] border-[#4285FF] text-white"
                        : "bg-[#070B18]/70 border-white/20"
                    }`}
                  >
                    {rememberMe && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="sr-only"
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  className="font-medium text-[#35E5E5] hover:text-white transition"
                >
                  Forgot password?
                </button>
              </div>

              {showForgotHelp && (
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.12] px-3.5 py-2.5 text-xs text-[#A6B5CB] leading-relaxed">
                  Password resets are managed by your workspace administrator, or you can create a
                  new profile with <Link to="/register" className="text-[#35E5E5] hover:underline">Create Account</Link>.
                </div>
              )}

              {/* Primary Sign In CTA */}
              <button
                type="submit"
                disabled={loading || loginSuccess}
                className="w-full mt-2 rounded-xl py-3.5 px-5 font-semibold text-sm text-white bg-gradient-to-r from-[#4285FF] via-[#3B9BFF] to-[#9B6DFF] hover:brightness-110 active:scale-[0.985] disabled:opacity-65 transition-all duration-150 shadow-[0_12px_30px_-8px_rgba(66,133,255,0.55)] flex items-center justify-center gap-2"
              >
                {loading ? (
                  <AudioFrequencyIndicator label="Signing In..." />
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {/* Secondary Section */}
              <div className="pt-4 border-t border-white/[0.1] flex flex-col items-center gap-3 text-center">
                <p className="text-xs text-[#A6B5CB]">
                  Don&apos;t have an account?{" "}
                  <Link
                    to="/register"
                    className="font-semibold text-[#35E5E5] hover:text-white transition"
                  >
                    Create Account
                  </Link>
                </p>

                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={loading || loginSuccess}
                  className="text-[11px] font-medium text-[#A6B5CB]/75 hover:text-[#35E5E5] transition"
                >
                  Explore with Guest Demo Access
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      {/* Subtle Bottom Spacer / Status Footer */}
      <footer className="relative z-10 max-w-7xl mx-auto w-full px-6 sm:px-10 pb-5 pt-2 flex items-center justify-between text-[11px] text-[#A6B5CB]/60">
        <span>Duo Speech · Digital Speech Therapy</span>
        <span className="hidden sm:inline">Protected Session · Real-Time Speech AI</span>
      </footer>
    </div>
  );
}
