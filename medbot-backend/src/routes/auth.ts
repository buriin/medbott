import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "../config/db";
import { authMiddleware, AuthRequest } from "../middleware/auth";

const router = Router();

// ─── POST /api/auth/register ────────────────────────────────────────────────
router.post("/register", async (req: Request, res: Response): Promise<void> => {
  const { username, email, password } = req.body;

  // Basic validation
  if (!username || !email || !password) {
    res.status(400).json({ error: "Tous les champs sont requis." });
    return;
  }

  if (password.length < 6) {
    res
      .status(400)
      .json({ error: "Le mot de passe doit contenir au moins 6 caractères." });
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    res.status(400).json({ error: "Adresse email invalide." });
    return;
  }

  try {
    // Check if user already exists
    const [existing] = await pool.query(
      "SELECT id FROM users WHERE email = ? OR username = ?",
      [email, username]
    ) as any[];

    if (existing.length > 0) {
      res
        .status(409)
        .json({ error: "Cet email ou nom d'utilisateur est déjà utilisé." });
      return;
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Insert user
    const [result] = await pool.query(
      "INSERT INTO users (username, email, password) VALUES (?, ?, ?)",
      [username.trim(), email.toLowerCase().trim(), hashedPassword]
    ) as any[];

    const userId = result.insertId;

    // Generate JWT
    const token = jwt.sign(
      { userId, username: username.trim() },
      process.env.JWT_SECRET as string,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" } as any
    );

    res.status(201).json({
      message: "Compte créé avec succès.",
      token,
      user: { id: userId, username: username.trim(), email: email.toLowerCase().trim() },
    });
  } catch (err) {
    console.error("[Register] Error:", err);
    res.status(500).json({ error: "Erreur serveur. Veuillez réessayer." });
  }
});

// ─── POST /api/auth/login ────────────────────────────────────────────────────
router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ error: "Email et mot de passe requis." });
    return;
  }

  try {
    // Find user by email
    const [rows] = await pool.query(
      "SELECT id, username, email, password FROM users WHERE email = ?",
      [email.toLowerCase().trim()]
    ) as any[];

    if (rows.length === 0) {
      res.status(401).json({ error: "Email ou mot de passe incorrect." });
      return;
    }

    const user = rows[0];

    // Compare password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      res.status(401).json({ error: "Email ou mot de passe incorrect." });
      return;
    }

    // Generate JWT
    const token = jwt.sign(
      { userId: user.id, username: user.username },
      process.env.JWT_SECRET as string,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" } as any
    );

    res.json({
      message: "Connexion réussie.",
      token,
      user: { id: user.id, username: user.username, email: user.email },
    });
  } catch (err) {
    console.error("[Login] Error:", err);
    res.status(500).json({ error: "Erreur serveur. Veuillez réessayer." });
  }
});

// ─── POST /api/auth/logout ───────────────────────────────────────────────────
// JWT is stateless — logout is handled client-side by deleting the token.
// This endpoint exists for future blacklist logic or audit logging.
router.post("/logout", authMiddleware, (_req: AuthRequest, res: Response): void => {
  res.json({ message: "Déconnexion réussie." });
});

// ─── GET /api/auth/me ────────────────────────────────────────────────────────
router.get("/me", authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [rows] = await pool.query(
      "SELECT id, username, email, created_at FROM users WHERE id = ?",
      [req.userId]
    ) as any[];

    if (rows.length === 0) {
      res.status(404).json({ error: "Utilisateur introuvable." });
      return;
    }

    res.json({ user: rows[0] });
  } catch (err) {
    console.error("[Me] Error:", err);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

export default router;