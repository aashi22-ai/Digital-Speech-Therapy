import React, { useState } from "react";
import { ShieldCheck, Globe2, Activity, Mic, Award, TrendingUp } from "lucide-react";
import DuoMascot from "../mascot/DuoMascot";

const WAVE_BARS = [
  { height: "h-5", delay: "0ms", color: "bg-amber-300" },
  { height: "h-9", delay: "120ms", color: "bg-duo-yellow" },
  { height: "h-12", delay: "240ms", color: "bg-amber-400" },
  { height: "h-7", delay: "360ms", color: "bg-sky-400" },
  { height: "h-14", delay: "180ms", color: "bg-duo-yellow" },
  { height: "h-10", delay: "300ms", color: "bg-sky-300" },
  { height: "h-12", delay: "90ms", color: "bg-amber-400" },
  { height: "h-8", delay: "420ms", color: "bg-duo-yellow" },
  { height: "h-5", delay: "210ms", color: "bg-sky-400" },
];

export default function Login3DShowcase() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((-py * 12).toFixed(2)),
      y: Number((px * 14).toFixed(2)),
    });
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setTilt({ x: 0, y: 0 });
  };

  return (
    <section
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={handleMouseLeave}
      className="relative lg:w-[55%] bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-12 select-none border-b lg:border-b-0 lg:border-r border-slate-800/80"
    >
      {/* Ambient Executive Studio Lighting */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-duo-yellow/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-10 -right-24 w-96 h-96 rounded-full bg-duo-blue/15 blur-3xl" />

      {/* Animated 3D Perspective Floor Grid */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-52 overflow-hidden opacity-45">
        <div className="w-full h-full perspective-floor-grid" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-slate-950" />
      </div>

      {/* Top Brand & Enterprise Header */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-duo-yellow to-amber-500 border-b-4 border-duo-yellow-dark flex items-center justify-center text-2xl shadow-lg shadow-amber-500/20">
            <span>🐧</span>
          </div>
          <div>
            <span className="font-black text-xl tracking-wide text-white block leading-none">
              DUO <span className="text-duo-yellow">SPEECH</span>
            </span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mt-1 block">
              Clinical & Business Voice AI
            </span>
          </div>
        </div>

        <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-md text-[11px] font-bold text-amber-300 tracking-wide">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>ENTERPRISE CLOUD READY</span>
        </div>
      </div>

      {/* Center 3D Interactive Stage & Executive Copy */}
      <div className="relative z-10 my-8 lg:my-auto space-y-8">
        <div className="max-w-lg space-y-3">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight leading-tight text-white">
            Precision Speech Coaching for{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-duo-yellow via-amber-300 to-yellow-200">
              Global Professionals
            </span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 font-medium leading-relaxed">
            Real-time AI pronunciation scoring, phonetic diagnostics, and multilingual fluency
            training engineered for teams, clinicians, and confident communicators.
          </p>
        </div>

        {/* Interactive 3D Perspective Stage */}
        <div className="perspective-stage hidden sm:flex items-center justify-center py-6">
          <div
            className="relative w-full max-w-md h-80 flex items-center justify-center preserve-3d transition-transform duration-300 ease-out"
            style={{
              transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
            }}
          >
            {/* 3D Orbital Acoustic Rings */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center preserve-3d">
              <div className="w-80 h-80 rounded-full border border-duo-yellow/25 animate-orbit-ring shadow-[0_0_40px_rgba(255,200,0,0.08)]" />
              <div className="absolute w-64 h-64 rounded-full border border-sky-400/25 animate-orbit-ring-reverse" />
            </div>

            {/* Primary Elevated 3D Glassmorphic Telemetry Card */}
            <div className="animate-float-3d relative w-full rounded-3xl bg-slate-900/85 border border-white/15 backdrop-blur-xl p-5 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.75)] preserve-3d">
              {/* Top Card Status Row */}
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-duo-yellow/15 border border-duo-yellow/40 flex items-center justify-center">
                    <Mic className="w-4 h-4 text-duo-yellow" />
                  </div>
                  <div>
                    <p className="text-xs font-black text-white">Live Acoustic Telemetry</p>
                    <p className="text-[10px] font-semibold text-slate-400">
                      Multimodal Speech Assessment
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-black text-emerald-300 uppercase tracking-wider">
                  96% Clarity
                </span>
              </div>

              {/* Center Mascot + Waveform Equalizer */}
              <div className="flex items-center gap-4">
                <div className="rounded-2xl bg-gradient-to-b from-slate-800/90 to-slate-900 border border-white/10 p-2 shrink-0">
                  <DuoMascot mood={isHovered ? "cheering" : "speaking"} size="sm" />
                </div>

                <div className="flex-1 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                    <span>Executive Pronunciation</span>
                    <span className="text-duo-yellow font-black">94.8%</span>
                  </div>

                  {/* Animated 3D Sound Equalizer */}
                  <div className="h-14 rounded-2xl bg-slate-950/80 border border-white/10 px-3 flex items-center justify-between gap-1.5">
                    {WAVE_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className={`w-2 rounded-full ${bar.height} ${bar.color} animate-voice-bar`}
                        style={{ animationDelay: bar.delay }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                    <span>EN · ES · FR · DE · HI</span>
                    <span className="text-sky-300">Real-Time Word Diff</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Floating 3D Satellite Chip — Top Right */}
            <div className="animate-float-badge-a absolute -top-2 -right-5 bg-white text-slate-900 rounded-2xl px-3.5 py-2 shadow-2xl border border-amber-200 flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-amber-100 flex items-center justify-center text-amber-600">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase text-slate-400 leading-none">
                  Fluency Gain
                </p>
                <p className="text-xs font-black text-slate-900">+32% in 14 Days</p>
              </div>
            </div>

            {/* Floating 3D Satellite Chip — Bottom Left */}
            <div className="animate-float-badge-b absolute -bottom-2 -left-5 bg-slate-800/95 text-white rounded-2xl px-3.5 py-2 shadow-2xl border border-sky-400/30 backdrop-blur-md flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-300">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400 leading-none">
                  Verified Engine
                </p>
                <p className="text-xs font-black text-white">Gemini AI + Whisper</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Executive Trust Metrics */}
      <div className="relative z-10 grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-duo-yellow shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-white truncate">Real-Time ASR</p>
            <p className="text-[10px] font-semibold text-slate-400 truncate">Word-level accuracy</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-sky-400 shrink-0">
            <Globe2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-white truncate">5 Languages</p>
            <p className="text-[10px] font-semibold text-slate-400 truncate">EN, ES, FR, DE, HI</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-white truncate">Secure Access</p>
            <p className="text-[10px] font-semibold text-slate-400 truncate">Encrypted JWT Auth</p>
          </div>
        </div>
      </div>
    </section>
  );
}
