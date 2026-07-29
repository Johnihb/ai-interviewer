import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Check,
  ClipboardList,
  Clock3,
  FileText,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useGeminiStore } from "../stores/geminiStore";

const SESSION_LENGTH_MS = 24 * 60 * 60 * 1000;

const formatTime = (milliseconds) => {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
};

const useSessionTime = (createdAt) => {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const startedAt = createdAt ? new Date(createdAt).getTime() : NaN;
  const remaining = Number.isNaN(startedAt) ? null : startedAt + SESSION_LENGTH_MS - now;
  return { remaining, expired: remaining !== null && remaining <= 0 };
};

const StatusPill = ({ done }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-widest ${
    done
      ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
      : "border-white/[0.08] bg-white/[0.03] text-neutral-500"
  }`}>
    {done && <Check className="h-3 w-3" />}
    {done ? "Complete" : "Pending"}
  </span>
);

export default function Dashboard() {
  const questions = useGeminiStore((state) => state.questions);
  const feedback = useGeminiStore((state) => state.feedback);
  const cvResult = useGeminiStore((state) => state.cvResult);
  const role = useGeminiStore((state) => state.role);
  const sessionCreatedAt = useGeminiStore((state) => state.sessionCreatedAt);
  const { remaining, expired } = useSessionTime(sessionCreatedAt);

  const assessmentDone = Boolean(feedback?.overall);
  const cvDone = Boolean(cvResult);
  const questionsReady = questions.length > 0;
  const completedSteps = [questionsReady, assessmentDone, cvDone].filter(Boolean).length;
  const score = feedback?.overall?.score;
  const nextPath = !questionsReady ? "/skillsForm" : !assessmentDone ? "/questions" : !cvDone ? "/cv" : "/questions";
  const nextLabel = !questionsReady ? "Create assessment" : !assessmentDone ? "Answer questions" : !cvDone ? "Review CV" : "View assessment";

  const steps = [
    { label: "Assessment generated", detail: questionsReady ? `${questions.length} questions ready` : "Choose a role and generate questions", done: questionsReady, icon: ClipboardList },
    { label: "Answers evaluated", detail: assessmentDone ? "Score available" : "Submit answers for evaluation", done: assessmentDone, icon: BarChart3 },
    { label: "CV reviewed", detail: cvDone ? "Review complete" : "Upload CV for feedback", done: cvDone, icon: FileText },
  ];

  return (
    <main className="min-h-[90dvh] px-4 pb-12 pt-24 text-white">
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(255,255,255,0.04)_0%,_transparent_55%)]" />

      <div className="mx-auto max-w-5xl">
        <div className="mb-8 h-px bg-gradient-to-r from-transparent via-neutral-500 to-transparent" />

        <section className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-neutral-500">
              <Sparkles className="h-3.5 w-3.5" />
              Interview control room
            </div>
            <h1 className="text-3xl font-light tracking-tight sm:text-4xl">Your preparation, in focus.</h1>
            <p className="mt-2 text-sm font-light text-neutral-500">
              {role ? `${role} session` : "No active role selected"} · {completedSteps}/3 preparation steps complete
            </p>
          </div>

          <Link to={nextPath} className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-medium text-black transition-transform hover:scale-[1.02] active:scale-[0.98]">
            {nextLabel}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </section>

        <section className="grid gap-4 md:grid-cols-[1.25fr_0.75fr]">
          <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-neutral-500">Interview score</p>
                <div className="mt-5 flex items-end gap-2">
                  <span className="text-6xl font-light tracking-tighter">{score ?? "—"}</span>
                  <span className="mb-2 text-sm text-neutral-500">/ 10</span>
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04]">
                <BarChart3 className="h-5 w-5 text-neutral-300" />
              </div>
            </div>
            <div className="mt-7 h-px bg-white/[0.08]" />
            <p className="mt-4 text-sm font-light text-neutral-500">
              {assessmentDone ? feedback.overall.summary : "Your score appears after answers are evaluated."}
            </p>
          </div>

          <div className={`rounded-2xl border p-6 ${expired ? "border-rose-400/25 bg-rose-400/[0.04]" : "border-white/[0.09] bg-white/[0.025]"}`}>
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-[0.18em] text-neutral-500">Session lifetime</p>
              {expired ? <ShieldAlert className="h-4 w-4 text-rose-300" /> : <Clock3 className="h-4 w-4 text-neutral-400" />}
            </div>
            <p className={`mt-5 font-mono text-4xl tracking-tight ${expired ? "text-rose-300" : "text-white"}`}>
              {remaining === null ? "--:--:--" : formatTime(remaining)}
            </p>
            <p className="mt-3 text-sm font-light text-neutral-500">
              {remaining === null ? "Timer starts when an assessment is generated." : expired ? "Session expired. Start a new assessment." : "Remaining before this session is removed."}
            </p>
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-sm">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-neutral-500">Preparation path</p>
              <h2 className="mt-2 text-xl font-light">Complete what matters next.</h2>
            </div>
            <span className="text-sm tabular-nums text-neutral-500">{completedSteps}/3</span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {steps.map(({ label, detail, done, icon: Icon }, index) => (
              <div key={label} className="relative rounded-xl border border-white/[0.07] bg-black/10 p-4">
                <span className="mb-5 block font-mono text-xs text-neutral-600">0{index + 1}</span>
                <Icon className={`mb-4 h-5 w-5 ${done ? "text-emerald-300" : "text-neutral-500"}`} />
                <p className="text-sm text-white/90">{label}</p>
                <p className="mt-1 min-h-10 text-xs font-light leading-relaxed text-neutral-500">{detail}</p>
                <div className="mt-4"><StatusPill done={done} /></div>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-8 h-px bg-gradient-to-r from-transparent via-neutral-700 to-transparent" />
      </div>
    </main>
  );
}
