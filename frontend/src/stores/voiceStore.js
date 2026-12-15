import { create } from "zustand";
import axios from "../lib/axios";

const getApiError = (error, fallback) =>
  error?.response?.data?.description ||
  error?.response?.data?.message ||
  fallback;

const initialState = {
  sessions: [],
  activeSession: null,
  loading: false,
  saving: false,
  summaryLoading: false,
  error: null,
};

export const useVoiceStore = create((set, get) => ({
  ...initialState,

  createSession: async ({ role, vacancy }) => {
    set({ loading: true, error: null });
    try {
      const response = await axios.post("/voice/sessions", { role, vacancy });
      const payload = response.data.data;

      set({
        activeSession: {
          ...payload.session,
          messages: [],
          transcript: "",
          summary: null,
        },
      });

      return payload;
    } catch (error) {
      const message = getApiError(error, "Could not start the voice interview");
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ loading: false });
    }
  },

  saveTranscript: async (sessionId, { messages, durationSeconds, final, vapiCallId }) => {
    set({ saving: true, error: null });
    try {
      const response = await axios.put(`/voice/sessions/${sessionId}/transcript`, {
        messages,
        durationSeconds,
        final,
        vapiCallId,
      });
      const saved = response.data.data;

      set((state) => ({
        activeSession:
          state.activeSession?._id === sessionId
            ? {
                ...state.activeSession,
                status: saved.status,
                durationSeconds: saved.durationSeconds,
                summaryStatus: saved.summaryStatus,
                transcript:
                  state.activeSession.transcript ||
                  messages
                    .map(
                      (message) =>
                        `${message.role === "assistant" ? "Interviewer" : "Candidate"}: ${message.text}`,
                    )
                    .join("\n"),
              }
            : state.activeSession,
      }));

      return saved;
    } catch (error) {
      const message = getApiError(error, "Could not save the transcript");
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ saving: false });
    }
  },

  generateSummary: async (sessionId) => {
    set({ summaryLoading: true, error: null });
    try {
      const response = await axios.post(`/voice/sessions/${sessionId}/summary`);
      const data = response.data.data;

      set((state) => ({
        activeSession:
          state.activeSession?._id === sessionId
            ? {
                ...state.activeSession,
                summary: data.summary ?? state.activeSession.summary,
                summaryStatus: data.summaryStatus ?? "ready",
                summaryGeneratedAt: data.summaryGeneratedAt,
              }
            : state.activeSession,
      }));

      return data;
    } catch (error) {
      const message = getApiError(error, "Could not generate the study report");
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ summaryLoading: false });
    }
  },

  loadSessions: async () => {
    set({ loading: true, error: null });
    try {
      const response = await axios.get("/voice/sessions");
      set({ sessions: response.data.data ?? [] });
    } catch (error) {
      set({ error: getApiError(error, "Could not load voice interviews") });
    } finally {
      set({ loading: false });
    }
  },

  loadSession: async (sessionId) => {
    set({ loading: true, error: null });
    try {
      const response = await axios.get(`/voice/sessions/${sessionId}`);
      set({ activeSession: response.data.data });
      return response.data.data;
    } catch (error) {
      const message = getApiError(error, "Could not load the voice interview");
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ loading: false });
    }
  },

  deleteSession: async (sessionId) => {
    set({ error: null });
    try {
      await axios.delete(`/voice/sessions/${sessionId}`);
      set((state) => ({
        sessions: state.sessions.filter((item) => item._id !== sessionId),
        activeSession:
          state.activeSession?._id === sessionId ? null : state.activeSession,
      }));
    } catch (error) {
      const message = getApiError(error, "Could not delete the voice interview");
      set({ error: message });
      throw new Error(message);
    }
  },

  reset: () => set(initialState),

  clearActiveSession: () => set({ activeSession: null, error: null }),

  addSessionToList: (session) => {
    if (!session?._id) return;
    const sessions = get().sessions.filter((item) => item._id !== session._id);
    set({ sessions: [session, ...sessions].slice(0, 30) });
  },
}));
