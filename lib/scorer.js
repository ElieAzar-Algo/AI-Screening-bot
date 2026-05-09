const OpenAI = require("openai");
const { buildScoringPrompt } = require("./rubric");

const BATCH_SIZE = 5;
const OPENAI_MODEL = "gpt-4o";
const DEEPSEEK_MODEL = "deepseek-chat";

async function scoreSingleCV({ client, model, cv, roleName, roleText, scoringFields }) {
  const { systemPrompt, userPrompt, fieldKeys } = buildScoringPrompt({
    roleName,
    roleText,
    scoringFields,
    cvText: cv.text.slice(0, 12000),
    filename: cv.filename,
  });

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
  provider = provider === "deepseek" ? "deepseek" : "openai";
  const providerConfig =
    provider === "deepseek"
      ? { baseURL: "https://api.deepseek.com", model: DEEPSEEK_MODEL }
      : { baseURL: undefined, model: OPENAI_MODEL };
  const client = new OpenAI({ apiKey, baseURL: providerConfig.baseURL });
  const fieldKeys = scoringFields.map((f) =>
    f.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
  );

  const results = [];
  let done = 0;

  for (let i = 0; i < cvs.length; i += BATCH_SIZE) {
    const batch = cvs.slice(i, i + BATCH_SIZE);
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
  }

  return results;
}

module.exports = { scoreAllCVs };
