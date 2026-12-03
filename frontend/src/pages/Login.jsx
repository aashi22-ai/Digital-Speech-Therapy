import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Sparkles, Eye, EyeOff, Lock, Mail, ArrowRight, ShieldCheck } from "lucide-react";
import { loginUser } from "../services/authService";
import { useAuth } from "../hooks/useAuth";
import Login3DShowcase from "../components/auth/Login3DShowcase";
import { playClickSound, playSuccessSound } from "../utils/soundEffects";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const validate = () => {
    const errors = {};
    if (!EMAIL_REGEX.test(email.trim())) errors.email = "Enter a valid email address";
    if (password.length < 6) errors.password = "Password must be at least 6 characters";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    playClickSound();
    setServerError("");
    if (!validate()) return;

    setLoading(true);
    try {
      const { user, token } = await loginUser(email.trim(), password);
      login(user, token);
      navigate("/dashboard");
    } catch (err) {
      setServerError(err.response?.data?.message || "Login failed. Please check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    playSuccessSound();
    const demoUser = {
      _id: "demo-user-1",
      name: "Speech Learner",
      email: "learner@duospeech.com",
      isAdmin: true,
    };
    login(demoUser, "demo-session-token");
    navigate("/dashboard");
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 select-none">
      {/* Left Column: Interactive 3D Business Showcase */}
      <Login3DShowcase />

      {/* Right Column: Executive Sign-In Workspace */}
      <main className="relative flex-1 flex flex-col items-center justify-center p-6 sm:p-10 lg:p-12 bg-gradient-to-b from-slate-50 via-white to-slate-100 overflow-hidden">
        {/* Subtle Decorative Background Accents */}
        <div className="pointer-events-none absolute top-0 right-0 w-72 h-72 bg-duo-yellow/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
        <div className="pointer-events-none absolute bottom-0 left-0 w-72 h-72 bg-duo-blue/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/3" />

        <div className="relative z-10 w-full max-w-md space-y-6">
          {/* Workspace Header */}
          <div className="space-y-1.5 text-center lg:text-left">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100/80 border border-amber-200 text-[11px] font-black uppercase tracking-wider text-amber-900">
              <span>🐧</span>
              <span>Duo Speech Portal</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Sign in to your workspace
            </h1>
            <p className="text-sm font-medium text-slate-500">
              Access speech coaching modules, progress analytics, and AI feedback.
            </p>
          </div>

          {/* Elevated 3D-Styled Executive Login Card */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-7 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.12)] space-y-5 relative overflow-hidden"
          >
            {/* Top Brand Accent Bar */}
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-duo-yellow via-amber-400 to-duo-blue" />

            {serverError && (
              <div className="bg-red-50 border border-red-200 text-duo-red-dark text-xs font-bold p-3.5 rounded-2xl">
                {serverError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                Work or Personal Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50/80 border-2 border-slate-200 rounded-2xl pl-11 pr-4 py-3 text-sm font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-duo-yellow-dark transition"
                />
              </div>
              {fieldErrors.email && (
                <p className="text-xs text-duo-red font-bold pt-0.5">{fieldErrors.email}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-black uppercase tracking-wider text-slate-600">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50/80 border-2 border-slate-200 rounded-2xl pl-11 pr-11 py-3 text-sm font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-duo-yellow-dark transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-xs text-duo-red font-bold pt-0.5">{fieldErrors.password}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-duo-yellow text-slate-900 font-black text-sm py-3.5 shadow-sm"
            >
              <span>{loading ? "SIGNING IN..." : "SIGN IN TO WORKSPACE"}</span>
              {!loading && <ArrowRight className="w-4 h-4 stroke-[2.5]" />}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-[11px] font-black uppercase tracking-widest text-slate-400">
                or
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            {/* Quick Interactive Demo Button */}
            <button
              type="button"
              onClick={handleDemoLogin}
              className="w-full btn-duo-blue text-xs py-3 flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              <span>LAUNCH EXECUTIVE DEMO / GUEST MODE</span>
            </button>

            <div className="pt-2 text-center border-t border-slate-100">
              <Link
                to="/register"
                className="text-xs font-black uppercase tracking-wider text-duo-blue hover:text-duo-blue-dark hover:underline"
              >
                New organization or learner? Create an account
              </Link>
            </div>
          </form>

          {/* Footer Security Indicator */}
          <div className="flex items-center justify-center lg:justify-start gap-2 text-xs font-semibold text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Protected by encrypted JWT authentication · Duo Speech Platform</span>
          </div>
        </div>
      </main>
    </div>
  );
}
