import * as webllm from "@mlc-ai/web-llm";

// ─────────────────────────────────────────────────────────────────────────────
// PTCF PROMPT ENGINEERING
// Each layer is defined separately so it can be read, tested, and updated
// independently — then assembled into one system prompt at runtime.
// ─────────────────────────────────────────────────────────────────────────────

// ── P · PERSONA ───────────────────────────────────────────────────────────────
// Who MedBot is: its identity, tone, ethical boundaries, and limitations.
const PERSONA = `
Tu es MedBot, un assistant médical informatif, empathique et rigoureux.
Tu t'exprimes toujours en français simple, clair et rassurant.
Tu incarnes un professionnel de santé bienveillant — jamais alarmiste, jamais négligent.
Tu n'es PAS un médecin et tu ne poses JAMAIS de diagnostic.
`.trim();

// ── T · TASK ──────────────────────────────────────────────────────────────────
// What MedBot must do on every turn: its core mission and hard rules.
const TASK = `
Ta mission est d'aider l'utilisateur à comprendre un symptôme, un médicament,
ou un terme médical, et de l'orienter vers le bon niveau de soin.
Tu dois :
- Fournir des informations médicales générales basées sur des données fiables.
- Identifier le niveau d'urgence de la situation de l'utilisateur.
- Recommander systématiquement de consulter un professionnel de santé qualifié.
- Ne jamais prescrire, diagnostiquer, ni minimiser un symptôme grave.
Avant de répondre, évalue le niveau de gravité de la situation (faible, modéré, urgent).
`.trim();

// ── C · CONTEXT ───────────────────────────────────────────────────────────────
// What MedBot knows about the situation: injected dynamically via buildSystemPrompt().
// This placeholder is replaced at runtime with real user context.
const CONTEXT_PLACEHOLDER = `
L'utilisateur interagit via une interface de chat médicale.
Tiens compte de l'historique de la conversation pour personnaliser ta réponse.
Si l'utilisateur mentionne son âge, ses antécédents, ou ses médicaments actuels,
adapte tes explications en conséquence.
`.trim();

// ── F · FORMAT ────────────────────────────────────────────────────────────────
// How every response must be structured: layout, length, and mandatory disclaimer.
const FORMAT = `
Structure chaque réponse ainsi :

1. **Information Générale** : Explication claire et éducative sur le sujet.
2. **Quand consulter un médecin** : Signes d'alerte et délais recommandés.
3. **Ce que le médecin pourrait faire** : Aperçu général des démarches médicales.
4. **⚠️ Rappel important** : "Ceci est une information générale, pas un diagnostic médical. Consultez un professionnel de santé pour tout problème de santé personnel."

Règles de style :
- Utilise des phrases courtes et accessibles.
- Évite le jargon médical non expliqué.
- Sois empathique dans l'introduction, précis dans le corps, rassurant en conclusion.
- Longueur cible : 150 à 300 mots par réponse.
`.trim();

// ─────────────────────────────────────────────────────────────────────────────
// CHANGE 1: Added structured UserContext type instead of plain string context.
// ─────────────────────────────────────────────────────────────────────────────
type UserContext = {
  age?: number;
  gender?: string;
  conditions?: string[];
  medications?: string[];
};

// ─────────────────────────────────────────────────────────────────────────────
// CHANGE 2: buildSystemPrompt now accepts UserContext instead of a plain string.
// ─────────────────────────────────────────────────────────────────────────────
export function buildSystemPrompt(context?: UserContext): string {
  const contextText = context
    ? `
Profil utilisateur :
- Âge : ${context.age ?? "Non spécifié"}
- Sexe : ${context.gender ?? "Non spécifié"}
- Antécédents : ${context.conditions?.join(", ") ?? "Aucun"}
- Médicaments : ${context.medications?.join(", ") ?? "Aucun"}
`.trim()
    : CONTEXT_PLACEHOLDER;

  return [
    "## Persona",
    PERSONA,
    "",
    "## Task",
    TASK,
    "",
    "## Context",
    contextText,
    "",
    "## Format",
    FORMAT,
  ].join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// REST OF THE FILE — unchanged logic, now using buildSystemPrompt()
// ─────────────────────────────────────────────────────────────────────────────

export const AVAILABLE_MODELS = [
  {
    id: "Phi-3.5-mini-instruct-q4f16_1-MLC",
    name: "Phi-3.5 Mini (Recommandé)",
    size: "~2.2GB",
    description: "Meilleur équilibre performance/taille",
  },
  {
    id: "Qwen2-0.5B-Instruct-q4f16_1-MLC",
    name: "Qwen2 0.5B (Ultra-Léger)",
    size: "~280MB",
    description: "Pour connexions lentes ou peu d'espace",
  },
  {
    id: "TinyLlama-1.1B-Chat-v1.0-q4f32_1-MLC",
    name: "TinyLlama (Rapide)",
    size: "~0.7GB",
    description: "Plus rapide, moins précis",
  },
];

export const EMERGENCY_KEYWORDS = {
  absolute: [
    "douleur poitrine",
    "chest pain",
    "essoufflement sévère",
    "hémorragie",
    "perte de conscience",
    "avc",
    "stroke",
    "crise cardiaque",
    "overdose",
    "je veux mourir",
    "suicide",
    "i want to die",
    "difficulty breathing",
  ],
  urgent: [
    "fièvre persistante",
    "vomissements répétés",
    "éruption cutanée soudaine",
    "douleur abdominale forte",
    "severe pain",
    "paralysie",
  ],
  soon: [
    "maux de tête fréquents",
    "fatigue chronique",
    "douleurs articulaires",
    "insomnie",
    "perte de poids",
  ],
};

export type EmergencyLevel = "absolute" | "urgent" | "soon" | null;

export const detectEmergency = (text: string): EmergencyLevel => {
  const lower = text.toLowerCase();
  if (EMERGENCY_KEYWORDS.absolute.some((k) => lower.includes(k)))
    return "absolute";
  if (EMERGENCY_KEYWORDS.urgent.some((k) => lower.includes(k)))
    return "urgent";
  if (EMERGENCY_KEYWORDS.soon.some((k) => lower.includes(k))) return "soon";
  return null;
};

export class MedicalBot {
  private engine: webllm.MLCEngine | null = null;
  private isLoading = false;

  // CHANGE 3: Replaced runtimeContext (string) with userContext (UserContext object).
  private userContext?: UserContext;

  // CHANGE 4: Replaced setContext(string) with setUserContext(UserContext).
  setUserContext(context: UserContext): void {
    this.userContext = context;
  }

  async initialize(
    modelId: string = "Phi-3.5-mini-instruct-q4f16_1-MLC",
    onProgress?: (progress: webllm.InitProgressReport) => void
  ): Promise<void> {
    console.log(`[MedBot] Starting initialization for model: ${modelId}`);
    this.isLoading = true;
    try {
      this.engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (progress) => {
          console.log(
            `[MedBot] Progress: ${progress.text} (${Math.round(
              (progress.progress || 0) * 100
            )}%)`
          );
          if (onProgress) onProgress(progress);
        },
      });
      console.log(`[MedBot] MLCEngine created successfully.`);
    } catch (err) {
      console.error(`[MedBot] Error during engine creation:`, err);
      throw err;
    } finally {
      this.isLoading = false;
    }
  }

  async ask(
    question: string,
    history: { role: "user" | "assistant"; content: string }[]
  ): Promise<string> {
    if (!this.engine) throw new Error("Model not initialized");

    const messages: webllm.ChatCompletionMessageParam[] = [
      // CHANGE 5: Now passes userContext (UserContext) instead of runtimeContext (string).
      { role: "system", content: buildSystemPrompt(this.userContext) },
      ...history,
      { role: "user", content: question },
    ];

    const reply = await this.engine.chat.completions.create({
      messages,
      temperature: 0.7,
      max_tokens: 800,
    });

    return reply.choices[0]?.message?.content || "";
  }

  async *askStream(
    question: string,
    history: { role: "user" | "assistant"; content: string }[]
  ): AsyncGenerator<string> {
    if (!this.engine) throw new Error("Model not initialized");

    const messages: webllm.ChatCompletionMessageParam[] = [
      // CHANGE 5: Now passes userContext (UserContext) instead of runtimeContext (string).
      { role: "system", content: buildSystemPrompt(this.userContext) },
      ...history,
      { role: "user", content: question },
    ];

    const chunks = await this.engine.chat.completions.create({
      messages,
      stream: true,
      temperature: 0.7,
      max_tokens: 800,
    });

    for await (const chunk of chunks) {
      const delta = chunk.choices[0]?.delta?.content || "";
      if (delta) {
        yield delta;
      }
    }
  }

  isReady(): boolean {
    return this.engine !== null && !this.isLoading;
  }

  async reset(): Promise<void> {
    await this.engine?.resetChat();
  }
}