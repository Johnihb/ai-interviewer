import express from "express";
import { verifyToken } from "../middleware/validation-result/verifyToken.middleware.js";
import {
  createVoiceSession,
  saveTranscript,
  generateVoiceSummary,
  listVoiceSessions,
  getVoiceSession,
  deleteVoiceSession,
} from "../controllers/ai/voice.controller.js";

const router = express.Router();

router.post("/sessions", verifyToken, createVoiceSession);
router.get("/sessions", verifyToken, listVoiceSessions);
router.get("/sessions/:id", verifyToken, getVoiceSession);
router.put("/sessions/:id/transcript", verifyToken, saveTranscript);
router.post("/sessions/:id/summary", verifyToken, generateVoiceSummary);
router.delete("/sessions/:id", verifyToken, deleteVoiceSession);

export default router;
