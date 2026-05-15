function buildScoringPrompt({ roleName, roleText, scoringFields, cvText, filename }) {
  const fieldCount = scoringFields.length;
  const weightPct = Math.round(100 / fieldCount);

  const fieldLines = scoringFields
    .map((f, i) => {
      const desc = f.description ? ` — ${f.description}` : "";
      return `${i + 1}. **${f.name}** (weight: ${weightPct}%)${desc}`;
    })
    .join("\n");

  const fieldKeys = scoringFields.map((f) =>
    f.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
  );

  const scoresSchema = fieldKeys
    .map((k, i) => `    "${k}": "<0-10 score for ${scoringFields[i].name}>"`)
    .join(",\n");

  const totalFormula = fieldKeys
    .map((k) => k)
    .join(" + ");

  const systemPrompt = `You are a strict recruiter. Score CVs analytically. Return ONLY valid JSON matching the schema. Never inflate scores.`;

  const userPrompt = `JOB: ${roleName || "Role"}
${(roleText || "").slice(0, 1500)}

SCORE EACH 0-10:
${fieldLines}
(0-2=weak, 3-4=basic, 5-6=moderate, 7-8=strong, 9-10=exceptional)

EXTRACT FROM CV (factual, not scored):
- total_years_experience
- years_in_ksa (Saudi Arabia)
- years_in_gcc (UAE/Qatar/Bahrain/Kuwait/Oman, excl KSA)
- years_in_construction
If not mentioned, say "Not mentioned".

CV: ${filename}
${cvText}

Return JSON:
{"name":"...","file":"${filename}","current_role":"...","fixed":{"total_years_experience":"...","years_in_ksa":"...","years_in_gcc":"...","years_in_construction":"..."},"scores":{${fieldKeys.map(k => `"${k}":0`).join(",")}},"total":0,"risk":"Low|Medium|High","recommendation":"Strong Hire|Hire|Interview|Weak Fit|Reject","strengths":["","",""],"weaknesses":["","",""]}

total = ((${totalFormula}) / ${fieldCount}) * 10. Strong Hire>=75, Hire>=60, Interview>=45 with one field>=7, Weak Fit>=30, Reject<30.`;

  return { systemPrompt, userPrompt, fieldKeys };
}

module.exports = { buildScoringPrompt };
