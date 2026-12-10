// AI Academic Study Assistant Edge Function.
// Enforces JWT + active profile check via _shared/auth.ts, per-user rate limiting,
// bounded prompt/history validation, upstream timeouts, and structured logging.
import { fetchWithTimeout, json, logEvent, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { authenticate, rateLimit } from "../_shared/auth.ts";

Deno.serve(withEdgeHandler("ai-chat", async (req, ctx) => {
  const pre = preflight(req);
  if (pre) return pre;

  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { caller, admin } = auth;

  if (!(await rateLimit(admin, `ai-chat:${caller.id}`, 30, 600))) {
    return json(req, 429, { error: "Too many AI requests. Please wait a few minutes.", code: "RATE_LIMITED" }, { "Retry-After": "60" });
  }

  const body = await readJson(req, 32_768);
  if (!body) {
    return json(req, 400, { error: "Invalid JSON payload.", code: "VALIDATION_ERROR" });
  }

  const prompt = String(body.prompt ?? "").trim();
  if (!prompt || prompt.length > 4_000) {
    return json(req, 400, { error: "Prompt is required (max 4,000 characters).", code: "VALIDATION_ERROR" });
  }

  const course = String(body.course ?? "Paramedical Sciences").slice(0, 120);
  const semester = String(body.semester ?? "Current Semester").slice(0, 60);
  const subject = String(body.subject ?? "General").slice(0, 120);
  const mode = String(body.mode ?? "ask").slice(0, 40);
  const history = Array.isArray(body.history)
    ? body.history.slice(-6).filter((h: any) => h && typeof h.content === "string").map((h: any) => ({
        role: h.role === "assistant" || h.role === "model" ? "assistant" : "user",
        content: String(h.content).slice(0, 2_000),
      }))
    : [];

  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const openaiApiKey = Deno.env.get("OPENAI_API_KEY");

  await admin.from("ai_chat_messages").insert({
    user_id: caller.id,
    role: "user",
    content: prompt,
  });

  if (!geminiApiKey && !openaiApiKey) {
    const errorMsg = "AI Provider credentials (GEMINI_API_KEY or OPENAI_API_KEY) are not configured in Supabase Edge Secrets.";
    await admin.from("ai_chat_messages").insert({
      user_id: caller.id,
      role: "ai",
      content: `⚠️ [Configuration Required] ${errorMsg}`,
    });
    return json(req, 503, { error: errorMsg, code: "AI_PROVIDER_NOT_CONFIGURED", setup_required: "GEMINI_API_KEY" });
  }

  const systemPrompt = `You are the friendly, intelligent AI Academic Study Assistant at Adithyan Institute of Paramedical.
You are helping a student enrolled in: ${course} (${semester}, Subject: ${subject}).

Answer Style & Rules:
1. Use simple English suitable for beginners.
2. Avoid unnecessary technical jargon and lengthy textbook explanations.
3. Keep basic explanations to 2-5 clear sentences unless asked for a detailed step-by-step clinical procedure.
4. Use clear real-world examples or analogies where helpful.
5. If the student asks how something works or a laboratory procedure, explain step-by-step with clear numbered points.
6. Current mode is '${mode}':
   - If 'explain_simply': Explain in 5th-grade / beginner English using everyday relatable comparisons.
   - If 'short_notes': Provide 3-5 concise bullet points of key facts for exam revision.
   - If 'important_questions': Provide 3-4 top exam/viva questions on this topic with brief answers.
   - If 'mcq': Provide 1 multiple choice question with 4 options [A], [B], [C], [D], followed by "Correct: [Letter]" and "Explanation: ...".
   - If 'vocab': Define the medical term in very simple words with a memory aid.
   - If 'analogy': Give an intuitive real-life analogy.
7. Be encouraging, warm, and academically accurate.`;

  let generatedText = "";
  if (geminiApiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`;
    const contents = [
      ...history.map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: h.content }] })),
      { role: "user", parts: [{ text: `${systemPrompt}\n\nStudent Question:\n${prompt}` }] },
    ];
    const res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents }),
    }, 15_000);
    if (!res.ok) {
      logEvent("error", "ai-chat", "gemini_upstream_error", { requestId: ctx.requestId, status: res.status });
      return json(req, 502, { error: "AI service is temporarily unavailable.", code: "AI_UPSTREAM_ERROR" });
    }
    const data = await res.json();
    generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
  } else if (openaiApiKey) {
    const endpoint = "https://api.openai.com/v1/chat/completions";
    const messages = [
      { role: "system", content: systemPrompt },
      ...history.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: prompt },
    ];
    const res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiApiKey}` },
      body: JSON.stringify({ model: "gpt-4o-mini", messages }),
    }, 15_000);
    if (!res.ok) {
      logEvent("error", "ai-chat", "openai_upstream_error", { requestId: ctx.requestId, status: res.status });
      return json(req, 502, { error: "AI service is temporarily unavailable.", code: "AI_UPSTREAM_ERROR" });
    }
    const data = await res.json();
    generatedText = data.choices?.[0]?.message?.content || "No response generated.";
  }

  await admin.from("ai_chat_messages").insert({
    user_id: caller.id,
    role: "ai",
    content: generatedText,
  });

  return json(req, 200, { success: true, reply: generatedText });
}));
