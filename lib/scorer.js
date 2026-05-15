const OpenAI = require("openai");
const { buildScoringPrompt } = require("./rubric");

const BATCH_SIZE = 5;
const RATE_LIMITED_BATCH_SIZE = 1;
const RATE_LIMIT_DELAY_MS = 20000;
const MAX_RETRIES = 3;

const PROVIDER_CONFIG = {
  openai:   { baseURL: undefined,                                                   model: "gpt-4.1-mini",                      rateLimited: false },
  deepseek: { baseURL: "https://api.deepseek.com",                                  model: "deepseek-chat",                     rateLimited: false },
  grok:     { baseURL: "https://api.groq.com/openai/v1",                            model: "llama-3.1-8b-instant",              rateLimited: true  },
  gemini:   { baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",  model: "gemini-2.5-flash-lite-preview-06-17", rateLimited: true  },
};

async function scoreSingleCV({ client, model, cv, roleName, roleText, scoringFields }) {
  const { systemPrompt, userPrompt, fieldKeys } = buildScoringPrompt({
    roleName,
    roleText,
    scoringFields,
    cvText: cv.text.slice(0, 4000),
    filename: cv.filename,
  });

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await client.chat.completions.create({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

      const raw = response.choices[0].message.content;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        console.error(`Failed to parse JSON for ${cv.filename}:`, raw.slice(0, 200));
        parsed = buildFallback(cv, fieldKeys);
      }

      if (!parsed.name) parsed.name = cv.candidateName;
      if (!parsed.file) parsed.file = cv.filename;
      if (!parsed.scores) parsed.scores = {};
      if (!parsed.fixed) parsed.fixed = {};
      if (!parsed.strengths) parsed.strengths = ["Unable to parse"];
      if (!parsed.weaknesses) parsed.weaknesses = ["Unable to parse"];

      return parsed;
    } catch (err) {
      const status = err?.status || err?.response?.status;
      if (status === 429 && attempt < MAX_RETRIES) {
        const wait = RATE_LIMIT_DELAY_MS * attempt;
        console.log(`Rate limited on ${cv.filename}, waiting ${wait / 1000}s (attempt ${attempt}/${MAX_RETRIES})...`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      throw err;
    }
  }

  return buildFallback(cv, fieldKeys);
}

function buildFallback(cv, fieldKeys) {
  const scores = {};
  fieldKeys.forEach((k) => { scores[k] = 0; });

  return {
    name: cv.candidateName,
    file: cv.filename,
    current_role: "Unknown",
    fixed: {
      total_years_experience: "Unknown",
      years_in_ksa: "Unknown",
      years_in_gcc: "Unknown",
      years_in_construction: "Unknown",
    },
    scores,
    total: 0,
    risk: "High",
    recommendation: "Reject",
    strengths: ["CV could not be scored"],
    weaknesses: ["Scoring failed — review manually"],
  };
}

async function scoreAllCVs({ cvs, roleName, roleText, scoringFields, apiKey, provider = "openai", onProgress }) {
  const providerKey = PROVIDER_CONFIG[provider] ? provider : "openai";
  const providerConfig = PROVIDER_CONFIG[providerKey];
  const client = new OpenAI({ apiKey, baseURL: providerConfig.baseURL });
  const fieldKeys = scoringFields.map((f) =>
    f.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
  );

  const batchSize = providerConfig.rateLimited ? RATE_LIMITED_BATCH_SIZE : BATCH_SIZE;
  const results = [];
  let done = 0;

  for (let i = 0; i < cvs.length; i += batchSize) {
    const batch = cvs.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (cv) => {
        try {
          return await scoreSingleCV({
            client,
            model: providerConfig.model,
            cv,
            roleName,
            roleText,
            scoringFields,
          });
        } catch (err) {
          console.error(`Error scoring ${cv.filename}:`, err.message);
          return buildFallback(cv, fieldKeys);
        }
      })
    );
    results.push(...batchResults);
    done += batch.length;
    if (onProgress) onProgress(done, cvs.length);

    if (providerConfig.rateLimited && i + batchSize < cvs.length) {
      await new Promise((r) => setTimeout(r, 5000));
    }
  }

  return results;
}

module.exports = { scoreAllCVs };
