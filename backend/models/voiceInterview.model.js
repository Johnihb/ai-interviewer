import mongoose, { Schema } from "mongoose";

const voiceMessageSchema = new Schema(
  {
    role: {
      type: String,
      enum: ["assistant", "user"],
      required: true,
    },
    text: {
      type: String,
      required: true,
      maxlength: 5000,
    },
    at: { type: Date },
  },
  { _id: false },
);

const questionFeedbackSchema = new Schema(
  {
    question: { type: String, default: "" },
    answerSummary: { type: String, default: "" },
    feedback: { type: String, default: "" },
    betterAnswerTip: { type: String, default: "" },
  },
  { _id: false },
);

const summarySchema = new Schema(
  {
    overview: { type: String, default: "" },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    perQuestion: { type: [questionFeedbackSchema], default: [] },
    studyTopics: { type: [String], default: [] },
  },
  { _id: false },
);

const voiceInterviewSchema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    vacancy: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    status: {
      type: String,
      enum: ["created", "in_progress", "completed", "failed"],
      default: "created",
    },
    vapiCallId: { type: String },
    messages: { type: [voiceMessageSchema], default: [] },
    transcript: { type: String, default: "" },
    durationSeconds: { type: Number, default: 0, min: 0 },
    summaryStatus: {
      type: String,
      enum: ["none", "generating", "ready", "failed"],
      default: "none",
    },
    summary: { type: summarySchema, default: null },
    summaryGeneratedAt: { type: Date },
  },
  { timestamps: true },
);

voiceInterviewSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model("VoiceInterview", voiceInterviewSchema);
