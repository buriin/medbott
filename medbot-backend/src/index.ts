import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { initDB } from "./config/db";
import authRoutes from "./routes/auth";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// ─── Middleware ──────────────────────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use("/api/auth", authRoutes);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const start = async () => {
  try {
    await initDB();
    app.listen(PORT, () => {
      console.log(`[MedBot Backend] Server running on http://localhost:${PORT}`);
      console.log(`[MedBot Backend] Auth routes: /api/auth/register | /api/auth/login | /api/auth/logout`);
    });
  } catch (err) {
    console.error("[MedBot Backend] Failed to start:", err);
    process.exit(1);
  }
};

start();