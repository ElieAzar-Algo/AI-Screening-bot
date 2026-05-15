require("dotenv").config();
const express = require("express");
const path = require("path");
const { extractCVs } = require("./lib/extractor");
const { scoreAllCVs } = require("./lib/scorer");
const { generateReport } = require("./lib/excel");
const { readSettings, writeSettings } = require("./lib/settingsStore");

const app = express();
app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/reports", express.static(path.join(__dirname, "reports")));

let progressClients = [];

function broadcast(data) {
  const msg = `data: ${JSON.stringify(data)}\n\n`;
  progressClients.forEach((res) => res.write(msg));
}

app.get("/api/progress", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  progressClients.push(res);
  req.on("close", () => {
    progressClients = progressClients.filter((c) => c !== res);
  });
});

app.get("/api/settings", async (req, res) => {
  try {
    const settings = await readSettings();
    res.json(settings);
  } catch (err) {
    console.error("Settings read error:", err);
    res.status(500).json({ error: "Failed to read local settings." });
  }
});

app.post("/api/settings", async (req, res) => {
  try {
    const provider = ["openai","deepseek","grok","gemini"].includes(req.body.provider) ? req.body.provider : "openai";
    const next = {
      provider,
      apiKeys: {
        openai: (req.body?.apiKeys?.openai || "").trim(),
        deepseek: (req.body?.apiKeys?.deepseek || "").trim(),
        grok: (req.body?.apiKeys?.grok || "").trim(),
        gemini: (req.body?.apiKeys?.gemini || "").trim(),
      },
    };
    const saved = await writeSettings(next);
    res.json(saved);
  } catch (err) {
    console.error("Settings write error:", err);
    res.status(500).json({ error: "Failed to save local settings." });
  }
});

app.post("/api/test-key", async (req, res) => {
  const provider = ["openai","deepseek","grok","gemini"].includes(req.body.provider) ? req.body.provider : "openai";
  const apiKey = (req.body.apiKey || "").trim();

  if (!apiKey) {
    return res.json({ ok: false, reason: "invalid_key" });
  }

  const OpenAI = require("openai");
  const PROVIDER_ENDPOINTS = {
    openai:   { baseURL: undefined,                                                   model: "gpt-4.1-mini" },
    deepseek: { baseURL: "https://api.deepseek.com",                                  model: "deepseek-chat" },
    grok:     { baseURL: "https://api.groq.com/openai/v1",                            model: "llama-3.1-8b-instant" },
    gemini:   { baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",  model: "gemini-2.5-flash-lite-preview-06-17" },
  };
  const { baseURL, model } = PROVIDER_ENDPOINTS[provider] || PROVIDER_ENDPOINTS.openai;

  try {
    const client = new OpenAI({ apiKey, baseURL });
    await client.chat.completions.create({
      model,
      max_tokens: 5,
      messages: [{ role: "user", content: "Say OK" }],
    });
    res.json({ ok: true });
  } catch (err) {
    const status = err?.status || err?.response?.status;
    if (status === 401) {
      return res.json({ ok: false, reason: "invalid_key" });
    }
    if (status === 402) {
      return res.json({ ok: false, reason: "insufficient_balance" });
    }
    // Some providers return 400 with a balance error message
    const msg = (err?.message || "").toLowerCase();
    if (msg.includes("balance") || msg.includes("quota") || msg.includes("credit")) {
      return res.json({ ok: false, reason: "insufficient_balance" });
    }
    return res.json({ ok: false, reason: "invalid_key" });
  }
});


app.post("/api/screen", async (req, res) => {
  const { roleName, roleText, scoringFields, cvFolderPath } = req.body;
  const provider = ["openai","deepseek","grok","gemini"].includes(req.body.provider) ? req.body.provider : "openai";
  const inlineKey = (req.body.apiKey || "").trim();
  if (!cvFolderPath) {
    return res.status(400).json({ error: "CV folder path is required." });
  }
  if (!roleText) {
    return res.status(400).json({ error: "A job description is required." });
  }
  if (!scoringFields || scoringFields.length < 3 || scoringFields.length > 6) {
    return res.status(400).json({ error: "Between 3 and 6 scoring fields are required." });
  }

  try {
    const settings = await readSettings();
    const providerLabel = { openai: "OpenAI", deepseek: "DeepSeek", grok: "Grok", gemini: "Gemini" }[provider] || "OpenAI";
    const storedProviderKey = settings.apiKeys[provider] || "";
    const envProviderKey = { openai: process.env.OPENAI_API_KEY, deepseek: process.env.DEEPSEEK_API_KEY, grok: process.env.GROK_API_KEY, gemini: process.env.GEMINI_API_KEY }[provider] || "";
    const runtimeKey = inlineKey || storedProviderKey || envProviderKey;
    if (!runtimeKey) {
      return res.status(400).json({ error: `No ${providerLabel} API key provided.` });
    }

    broadcast({ stage: "extracting", message: "Extracting text from CVs..." });
    const cvs = await extractCVs(cvFolderPath);

    if (cvs.length === 0) {
      return res.status(400).json({ error: "No PDF or DOCX files found in the specified folder." });
    }

    broadcast({ stage: "extracting", message: `Found ${cvs.length} CVs. Starting scoring...` });

    const scores = await scoreAllCVs({
      cvs,
      roleName: roleName || "Role",
      roleText,
      scoringFields,
      provider,
      apiKey: runtimeKey,
      onProgress: (done, total) => {
        broadcast({ stage: "scoring", message: `Scoring CV ${done}/${total}...`, done, total });
      },
    });

    broadcast({ stage: "generating", message: "Generating Excel report..." });

    const filename = `CV_Screening_Report_${Date.now()}.xlsx`;
    const reportPath = path.join(__dirname, "reports", filename);

    await generateReport({
      scores,
      roleName: roleName || "Role",
      scoringFields,
      outputPath: reportPath,
    });

    broadcast({ stage: "done", message: "Report ready!", downloadUrl: `/reports/${filename}` });
    res.json({ downloadUrl: `/reports/${filename}`, totalScored: scores.length });
  } catch (err) {
    console.error("Screening error:", err);
    broadcast({ stage: "error", message: err.message });
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3010;
app.listen(PORT, () => {
  console.log(`CV Screener running at http://localhost:${PORT}`);
});
