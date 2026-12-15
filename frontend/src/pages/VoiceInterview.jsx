import { useCallback, useEffect, useRef, useState } from "react";
import Vapi from "@vapi-ai/web";
import toast from "react-hot-toast";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  FileText,
  History,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useVoiceStore } from "../stores/voiceStore";
import { useGeminiStore } from "../stores/geminiStore";
import { loadJobSetup, saveJobSetup } from "../lib/jobSetup";

const formatDuration = (seconds = 0) => {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
};

const formatDate = (value) => {
  if (!value) return "Just now";
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const statusLabel = (session) => {
  if (session?.summaryStatus === "ready") return "Report ready";
  if (session?.status === "completed") return "Completed";
  if (session?.status === "in_progress") return "In progress";
  if (session?.status === "failed") return "Failed";
  return "Not started";
};

const statusTone = (session) => {
  if (session?.summaryStatus === "ready") {
    return "border-emerald-400/20 bg-emerald-400/10 text-emerald-300";
  }
  if (session?.status === "completed") {
    return "border-sky-400/20 bg-sky-400/10 text-sky-300";
  }
  if (session?.status === "in_progress") {
    return "border-amber-400/20 bg-amber-400/10 text-amber-300";
  }
  return "border-white/10 bg-white/[0.04] text-neutral-400";
};

const StatusBadge = ({ session }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-widest ${statusTone(session)}`}
  >
    {statusLabel(session)}
  </span>
);

export default function VoiceInterview() {
  const sessions = useVoiceStore((state) => state.sessions);
  const activeSession = useVoiceStore((state) => state.activeSession);
  const loading = useVoiceStore((state) => state.loading);
  const saving = useVoiceStore((state) => state.saving);
  const summaryLoading = useVoiceStore((state) => state.summaryLoading);
  const loadSessions = useVoiceStore((state) => state.loadSessions);
  const loadSession = useVoiceStore((state) => state.loadSession);
  const createSession = useVoiceStore((state) => state.createSession);
  const saveTranscript = useVoiceStore((state) => state.saveTranscript);
  const generateSummary = useVoiceStore((state) => state.generateSummary);
  const deleteSession = useVoiceStore((state) => state.deleteSession);
  const clearActiveSession = useVoiceStore((state) => state.clearActiveSession);

  const [role, setRole] = useState(() => {
    const saved = loadJobSetup();
    const fallback = saved.role || useGeminiStore.getState().role || "";
    return fallback.slice(0, 120);
  });
  const [vacancy, setVacancy] = useState(() => loadJobSetup().vacancy.slice(0, 3000));
  const [callState, setCallState] = useState("idle");
  const [messages, setMessages] = useState([]);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [savedFinal, setSavedFinal] = useState(false);
  const [isSavingFinal, setIsSavingFinal] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);

  const vapiRef = useRef(null);
  const messagesRef = useRef([]);
  const sessionIdRef = useRef(null);
  const callIdRef = useRef(null);
  const startedAtRef = useRef(null);
  const elapsedRef = useRef(0);
  const inCallRef = useRef(false);
  const finalSaveRef = useRef(false);
  const endSaveTimerRef = useRef(null);
  const transcriptEndRef = useRef(null);
  const persistRef = useRef(() => {});

  const persistTranscript = useCallback(
    async (final = false, { silent = false } = {}) => {
      const sessionId = sessionIdRef.current;
      if (!sessionId || messagesRef.current.length === 0) return;

      if (final) {
        if (finalSaveRef.current) return;
        finalSaveRef.current = true;
        setIsSavingFinal(true);
      }

      const durationSeconds = startedAtRef.current
        ? Math.round((Date.now() - startedAtRef.current) / 1000)
        : elapsedRef.current;

      try {
        await saveTranscript(sessionId, {
          messages: messagesRef.current,
          durationSeconds,
          final,
          vapiCallId: callIdRef.current,
        });

        if (final) {
          setSavedFinal(true);
          await loadSessions();
          if (!silent) toast.success("Interview transcript saved");
        }
      } catch (error) {
        if (final) {
          finalSaveRef.current = false;
          if (!silent) toast.error(error.message || "Could not save the transcript");
        }
      } finally {
        if (final) setIsSavingFinal(false);
      }
    },
    [loadSessions, saveTranscript],
  );

  useEffect(() => {
    persistRef.current = persistTranscript;
  }, [persistTranscript]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (callState !== "active") return;

    const autosaveTimer = window.setInterval(() => {
      persistRef.current(false);
    }, 20000);

    const tickTimer = window.setInterval(() => {
      if (startedAtRef.current) {
        const next = Math.floor((Date.now() - startedAtRef.current) / 1000);
        elapsedRef.current = next;
        setElapsed(next);
      }
    }, 1000);

    return () => {
      window.clearInterval(autosaveTimer);
      window.clearInterval(tickTimer);
    };
  }, [callState]);

  useEffect(() => {
    if (callState === "active") {
      transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, callState]);

  useEffect(() => {
    if (callState !== "active" && callState !== "starting") return;

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "Your voice interview is still in progress.";
      return event.returnValue;
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [callState]);

  useEffect(() => {
    return () => {
      window.clearTimeout(endSaveTimerRef.current);

      if (vapiRef.current) {
        vapiRef.current.removeAllListeners();
        vapiRef.current.stop();
        vapiRef.current = null;
      }

      if (inCallRef.current && messagesRef.current.length > 0) {
        persistRef.current(true, { silent: true });
      }

      inCallRef.current = false;
    };
  }, []);

  const handleVapiMessage = (message) => {
    if (message?.type !== "transcript") return;
    if (message.transcriptType === "partial") return;

    const text = String(message.transcript ?? "").trim();
    if (!text) return;

    const nextRole =
      message.role === "assistant" || message.role === "bot" ? "assistant" : "user";
    const last = messagesRef.current[messagesRef.current.length - 1];

    if (last && last.role === nextRole && last.text === text) return;

    const entry = { role: nextRole, text, at: new Date().toISOString() };
    messagesRef.current = [...messagesRef.current, entry];
    setMessages(messagesRef.current);
  };

  const handleCallEnd = () => {
    inCallRef.current = false;
    setCallState("ended");
    setIsMuted(false);

    if (startedAtRef.current) {
      const next = Math.floor((Date.now() - startedAtRef.current) / 1000);
      elapsedRef.current = next;
      setElapsed(next);
    }

    window.clearTimeout(endSaveTimerRef.current);
    endSaveTimerRef.current = window.setTimeout(() => {
      persistRef.current(true);
    }, 800);
  };

  const handleStart = async (event) => {
    event.preventDefault();

    if (callState === "starting" || callState === "active") return;

    if (role.trim().length < 2) {
      toast.error("Please enter the job role");
      return;
    }

    if (vacancy.trim().length < 10) {
      toast.error("Please paste the vacancy description");
      return;
    }

    saveJobSetup({ role: role.trim(), vacancy: vacancy.trim() });

    setCallState("starting");
    setMessages([]);
    messagesRef.current = [];
    setElapsed(0);
    elapsedRef.current = 0;
    setSavedFinal(false);
    setShowTranscript(true);
    finalSaveRef.current = false;
    sessionIdRef.current = null;
    callIdRef.current = null;
    clearActiveSession();

    try {
      const payload = await createSession({
        role: role.trim(),
        vacancy: vacancy.trim(),
      });

      sessionIdRef.current = payload.session._id;

      const vapi = new Vapi(payload.token);
      vapiRef.current = vapi;

      vapi.on("call-start", () => {
        inCallRef.current = true;
        startedAtRef.current = Date.now();
        elapsedRef.current = 0;
        setElapsed(0);
        setCallState("active");
        toast.success("Voice interview started");
      });

      vapi.on("call-start-success", (event) => {
        if (event?.callId) callIdRef.current = event.callId;
      });

      vapi.on("message", handleVapiMessage);

      vapi.on("call-end", handleCallEnd);

      vapi.on("error", (error) => {
        console.error("Vapi error:", error);
        toast.error(
          error?.type === "audio-start-failed"
            ? "Your browser blocked audio. Tap start again and allow playback."
            : error?.message || "The voice connection ran into a problem.",
        );
      });

      await vapi.start(payload.assistantId, {
        variableValues: payload.variableValues,
      });
    } catch (error) {
      console.error("Could not start voice interview:", error);
      toast.error(error.message || "Could not start the voice interview");

      if (vapiRef.current) {
        vapiRef.current.removeAllListeners();
        vapiRef.current.stop();
        vapiRef.current = null;
      }

      setCallState("idle");
    }
  };

  const handleEndCall = () => {
    if (!vapiRef.current) return;
    vapiRef.current.stop();
  };

  const handleToggleMute = () => {
    if (!vapiRef.current) return;
    const next = !isMuted;
    vapiRef.current.setMuted(next);
    setIsMuted(next);
  };

  const handleSelectSession = async (id) => {
    if (callState === "active" || callState === "starting") {
      toast.error("End the current voice interview first");
      return;
    }

    if (isSavingFinal || (callState === "ended" && !savedFinal && messages.length > 0)) {
      toast.error("Your current transcript is still saving");
      return;
    }

    window.clearTimeout(endSaveTimerRef.current);

    try {
      const session = await loadSession(id);
      const nextMessages = session.messages ?? [];
      setMessages(nextMessages);
      messagesRef.current = nextMessages;
      setElapsed(session.durationSeconds ?? 0);
      elapsedRef.current = session.durationSeconds ?? 0;
      setRole(session.role ?? "");
      setVacancy(session.vacancy ?? "");
      setSavedFinal(session.status === "completed");
      setShowTranscript(true);
      setCallState(session.status === "completed" ? "ended" : "idle");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const handleGenerateSummary = async () => {
    if (!activeSession?._id) return;

    try {
      const result = await generateSummary(activeSession._id);
      if (result?.summaryStatus === "ready") {
        toast.success("Study report ready");
        await loadSessions();
      } else {
        toast("Your report is still being generated. Check back in a moment.");
      }
    } catch (error) {
      toast.error(error.message);
    }
  };

  const handleDelete = async () => {
    if (!activeSession?._id) return;
    if (callState === "active" || callState === "starting") {
      toast.error("End the voice interview before deleting it");
      return;
    }

    if (isSavingFinal || (callState === "ended" && !savedFinal && messages.length > 0)) {
      toast.error("Wait for the transcript to finish saving");
      return;
    }

    if (!window.confirm("Delete this voice interview and its study report?")) return;

    window.clearTimeout(endSaveTimerRef.current);

    try {
      await deleteSession(activeSession._id);
      setMessages([]);
      messagesRef.current = [];
      setElapsed(0);
      elapsedRef.current = 0;
      setSavedFinal(false);
      setCallState("idle");
      toast.success("Voice interview deleted");
      await loadSessions();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const handleNewInterview = () => {
    if (callState === "active" || callState === "starting") {
      toast.error("End the current voice interview first");
      return;
    }

    if (isSavingFinal || (callState === "ended" && !savedFinal && messages.length > 0)) {
      toast.error("Your transcript is still saving");
      return;
    }

    window.clearTimeout(endSaveTimerRef.current);
    clearActiveSession();
    setMessages([]);
    messagesRef.current = [];
    setElapsed(0);
    elapsedRef.current = 0;
    setSavedFinal(false);
    setCallState("idle");
    setShowTranscript(true);
    finalSaveRef.current = false;
    sessionIdRef.current = null;
    callIdRef.current = null;
  };

  const handleRetrySave = async () => {
    finalSaveRef.current = false;
    await persistRef.current(true);
  };

  const isLive = callState === "starting" || callState === "active";
  const transcriptPendingSave =
    callState === "ended" && !savedFinal && messages.length > 0;
  const canGenerate =
    activeSession?.status === "completed" &&
    (activeSession?.transcript?.length > 80 || messages.length > 0);

  return (
    <main className="min-h-[90dvh] px-4 pb-12 pt-24 text-white">
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(255,255,255,0.04)_0%,_transparent_55%)]" />

      <div className="mx-auto max-w-6xl">
        <div className="mb-8 h-px bg-gradient-to-r from-transparent via-neutral-500 to-transparent" />

        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-neutral-500">
              <Mic className="h-3.5 w-3.5" />
              Voice mock interview
            </div>
            <h1 className="text-3xl font-light tracking-tight sm:text-4xl">
              Practise out loud.
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-light text-neutral-500">
              Give Vapi the role and vacancy. It will run the interview, then you can
              turn the transcript into a study report whenever you are ready.
            </p>
          </div>

          {activeSession && !isLive && !isSavingFinal && !transcriptPendingSave && (
            <button
              onClick={handleNewInterview}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
              New interview
            </button>
          )}
        </header>

        <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="space-y-5">
            <form
              onSubmit={handleStart}
              className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-sm"
            >
              <div className="mb-5 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-neutral-400" />
                <h2 className="text-sm font-medium uppercase tracking-[0.18em] text-neutral-400">
                  Interview setup
                </h2>
              </div>

              <label htmlFor="voice-role" className="mb-2 block text-xs uppercase tracking-widest text-neutral-500">
                Job role
              </label>
              <input
                id="voice-role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                maxLength={120}
                placeholder="e.g. Senior Frontend Developer"
                className="mb-4 w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm text-white placeholder-neutral-600 outline-none transition-colors focus:border-white/25 focus:bg-white/[0.05]"
              />

              <label htmlFor="voice-vacancy" className="mb-2 block text-xs uppercase tracking-widest text-neutral-500">
                Vacancy description
              </label>
              <textarea
                id="voice-vacancy"
                value={vacancy}
                onChange={(event) => setVacancy(event.target.value)}
                maxLength={3000}
                rows={8}
                placeholder="Paste the job description or describe the role, skills, and responsibilities..."
                className="w-full resize-none rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-white placeholder-neutral-600 outline-none transition-colors focus:border-white/25 focus:bg-white/[0.05]"
              />
              <div className="mt-1 flex justify-end">
                <span className="text-[10px] tabular-nums text-neutral-600">
                  {vacancy.length} / 3000
                </span>
              </div>

              <button
                type="submit"
                disabled={loading || isLive}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3.5 text-sm font-medium text-black transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
              >
                {callState === "starting" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting to Vapi...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Start voice interview
                  </>
                )}
              </button>

              <p className="mt-3 text-center text-xs font-light text-neutral-600">
                The transcript autosaves every 20 seconds during the call.
              </p>
            </form>

            <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-sm">
              <div className="mb-4 flex items-center gap-2">
                <History className="h-4 w-4 text-neutral-400" />
                <h2 className="text-sm font-medium uppercase tracking-[0.18em] text-neutral-400">
                  Saved interviews
                </h2>
              </div>

              {sessions.length === 0 ? (
                <p className="text-sm font-light text-neutral-600">
                  Your completed voice interviews will appear here.
                </p>
              ) : (
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {sessions.map((session) => (
                    <button
                      key={session._id}
                      onClick={() => handleSelectSession(session._id)}
                      disabled={isSavingFinal || transcriptPendingSave}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        activeSession?._id === session._id
                          ? "border-white/20 bg-white/[0.06]"
                          : "border-white/[0.07] bg-black/10 hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-white/90">{session.role}</p>
                          <p className="mt-1 text-[11px] text-neutral-500">
                            {formatDate(session.createdAt)} ·{" "}
                            {formatDuration(session.durationSeconds)}
                          </p>
                        </div>
                        <StatusBadge session={session} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-sm">
            {isLive ? (
              <LiveCall
                session={activeSession}
                callState={callState}
                messages={messages}
                elapsed={elapsed}
                isMuted={isMuted}
                saving={saving}
                onToggleMute={handleToggleMute}
                onEndCall={handleEndCall}
                transcriptEndRef={transcriptEndRef}
              />
            ) : activeSession ? (
              <SessionReport
                session={activeSession}
                messages={messages}
                saving={saving}
                isSavingFinal={isSavingFinal}
                savedFinal={savedFinal}
                transcriptPendingSave={transcriptPendingSave}
                summaryLoading={summaryLoading}
                canGenerate={canGenerate}
                showTranscript={showTranscript}
                onToggleTranscript={() => setShowTranscript((value) => !value)}
                onGenerateSummary={handleGenerateSummary}
                onRetrySave={handleRetrySave}
                onDelete={handleDelete}
              />
            ) : (
              <EmptyState />
            )}
          </section>
        </div>

        <div className="mt-8 h-px bg-gradient-to-r from-transparent via-neutral-700 to-transparent" />
      </div>
    </main>
  );
}

function EmptyState() {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <Mic className="h-6 w-6 text-neutral-400" />
      </div>
      <h2 className="text-lg font-light text-white">Ready when you are</h2>
      <p className="mt-2 max-w-sm text-sm font-light leading-relaxed text-neutral-500">
        Add the role and vacancy on the left. Vapi will ask its own interview
        questions and your transcript will be saved for later.
      </p>
    </div>
  );
}

function LiveCall({
  session,
  callState,
  messages,
  elapsed,
  isMuted,
  saving,
  onToggleMute,
  onEndCall,
  transcriptEndRef,
}) {
  return (
    <div className="flex min-h-[520px] flex-col">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            {callState === "starting" ? "Connecting" : "Live interview"}
          </div>
          <h2 className="text-2xl font-light tracking-tight">
            {session?.role || "Voice interview"}
          </h2>
          <p className="mt-1 text-xs text-neutral-500">
            {saving ? "Saving transcript..." : "Transcript autosaves during the call"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-sm tabular-nums text-neutral-300">
            <Clock3 className="h-4 w-4 text-neutral-500" />
            {formatDuration(elapsed)}
          </div>
          <button
            onClick={onToggleMute}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
              isMuted
                ? "border-rose-400/30 bg-rose-400/10 text-rose-300"
                : "border-white/10 bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]"
            }`}
            title={isMuted ? "Unmute microphone" : "Mute microphone"}
          >
            {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            onClick={onEndCall}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 py-2.5 text-sm text-rose-200 transition-colors hover:bg-rose-400/15"
          >
            <PhoneOff className="h-4 w-4" />
            End
          </button>
        </div>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/20 p-4">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
            <Loader2 className="mb-3 h-5 w-5 animate-spin text-neutral-500" />
            <p className="text-sm font-light text-neutral-500">
              {callState === "starting"
                ? "Connecting to your interviewer..."
                : "The interviewer is about to begin. Allow microphone access when prompted."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message, index) => (
              <div
                key={`${message.at}-${index}`}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    message.role === "user"
                      ? "bg-white text-black"
                      : "border border-white/[0.08] bg-white/[0.04] text-white/85"
                  }`}
                >
                  <p className="mb-1 text-[10px] font-medium uppercase tracking-widest opacity-50">
                    {message.role === "user" ? "You" : "Interviewer"}
                  </p>
                  {message.text}
                </div>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}
      </div>
    </div>
  );
}

function SessionReport({
  session,
  messages,
  saving,
  isSavingFinal,
  savedFinal,
  transcriptPendingSave,
  summaryLoading,
  canGenerate,
  showTranscript,
  onToggleTranscript,
  onGenerateSummary,
  onRetrySave,
  onDelete,
}) {
  const summary = session.summary;
  const isGenerating = summaryLoading || session.summaryStatus === "generating";

  return (
    <div className="min-h-[520px]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
            <FileText className="h-3.5 w-3.5" />
            Interview record
          </div>
          <h2 className="text-2xl font-light tracking-tight">{session.role}</h2>
          <p className="mt-1 text-xs text-neutral-500">
            {formatDate(session.createdAt)} · {formatDuration(session.durationSeconds)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge session={session} />
          <button
            onClick={onDelete}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-neutral-500 transition-colors hover:border-rose-400/25 hover:bg-rose-400/10 hover:text-rose-300"
            title="Delete interview"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {(saving || isSavingFinal) && (
        <p className="mt-4 inline-flex items-center gap-2 text-xs text-neutral-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Saving transcript...
        </p>
      )}

      {transcriptPendingSave && !isSavingFinal && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3">
          <p className="text-xs text-amber-200/90">
            This transcript has not been saved to your account yet.
          </p>
          <button
            onClick={onRetrySave}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200 transition-colors hover:bg-amber-400/15"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry save
          </button>
        </div>
      )}

      {!summary && (
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-black/20 p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
              <BookOpen className="h-5 w-5 text-neutral-300" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm text-white/90">Turn this into a study report</h3>
              <p className="mt-1 text-xs leading-relaxed text-neutral-500">
                One AI summary with strengths, improvements, per-question feedback,
                and topics to revise. It is generated once and saved.
              </p>
              <button
                onClick={onGenerateSummary}
                disabled={!canGenerate || isGenerating}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-black transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating report...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate study report
                  </>
                )}
              </button>
              {!canGenerate && (
                <p className="mt-3 text-xs text-neutral-600">
                  Finish the voice interview to unlock the study report.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {summary && (
        <div className="mt-6 space-y-5">
          <section>
            <h3 className="mb-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
              Overview
            </h3>
            <p className="text-sm leading-relaxed text-white/80">{summary.overview}</p>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <SummaryList
              title="Strengths"
              items={summary.strengths}
              icon={CheckCircle2}
              tone="text-emerald-300"
            />
            <SummaryList
              title="Improvements"
              items={summary.improvements}
              icon={TrendingUp}
              tone="text-amber-300"
            />
          </div>

          {summary.perQuestion?.length > 0 && (
            <section>
              <h3 className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
                <Lightbulb className="h-3.5 w-3.5" />
                Question by question
              </h3>
              <div className="space-y-3">
                {summary.perQuestion.map((item, index) => (
                  <div
                    key={`${item.question}-${index}`}
                    className="rounded-xl border border-white/[0.07] bg-black/15 p-4"
                  >
                    <p className="text-sm text-white/90">{item.question}</p>
                    {item.answerSummary && (
                      <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                        <span className="text-neutral-400">Your answer: </span>
                        {item.answerSummary}
                      </p>
                    )}
                    {item.feedback && (
                      <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                        <span className="text-neutral-400">Feedback: </span>
                        {item.feedback}
                      </p>
                    )}
                    {item.betterAnswerTip && (
                      <p className="mt-2 text-xs leading-relaxed text-emerald-300/80">
                        <span className="text-emerald-300">Tip: </span>
                        {item.betterAnswerTip}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {summary.studyTopics?.length > 0 && (
            <section>
              <h3 className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
                <BookOpen className="h-3.5 w-3.5" />
                Study next
              </h3>
              <div className="flex flex-wrap gap-2">
                {summary.studyTopics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-neutral-300"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <div className="mt-6 border-t border-white/[0.07] pt-4">
        <button
          onClick={onToggleTranscript}
          className="inline-flex items-center gap-2 text-sm text-neutral-400 transition-colors hover:text-white"
        >
          {showTranscript ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {showTranscript ? "Hide transcript" : "Show transcript"}
        </button>

        {showTranscript && (
          <div className="mt-3 max-h-72 space-y-3 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/20 p-4">
            {messages.length === 0 ? (
              <p className="text-sm font-light text-neutral-600">
                No messages were saved for this interview.
              </p>
            ) : (
              messages.map((message, index) => (
                <div
                  key={`${message.at}-${index}`}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      message.role === "user"
                        ? "bg-white text-black"
                        : "border border-white/[0.08] bg-white/[0.04] text-white/85"
                    }`}
                  >
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-widest opacity-50">
                      {message.role === "user" ? "You" : "Interviewer"}
                    </p>
                    {message.text}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {savedFinal && (
        <p className="mt-4 text-xs text-emerald-300/70">Transcript saved.</p>
      )}
    </div>
  );
}

function SummaryList({ title, items = [], icon: Icon, tone }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/15 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-neutral-500">
        <Icon className={`h-3.5 w-3.5 ${tone}`} />
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-xs font-light text-neutral-600">Nothing noted yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item} className="flex gap-2 text-xs leading-relaxed text-neutral-400">
              <span className={`mt-1 h-1 w-1 shrink-0 rounded-full ${tone.replace("text-", "bg-")}`} />
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
