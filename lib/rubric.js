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

  const systemPrompt = `You are a senior recruiter performing structured candidate screening.
You must be strict, analytical, and never inflate scores. If information is missing, score conservatively.
You MUST return valid JSON matching the exact schema specified.`;

  const userPrompt = `## JOB DESCRIPTION — ${roleName || "Role"}
${roleText || "No job description provided."}

## SCORING CRITERIA (score each 0-10)

${fieldLines}

Each field is scored 0-10 where:
- 0-2: No evidence or very weak
- 3-4: Minimal / basic evidence
- 5-6: Moderate / competent
- 7-8: Strong / above average
- 9-10: Exceptional / expert level

## FIXED EXPERIENCE FIELDS (extract factual data from the CV)

These are NOT scored. Extract the actual values:
- **Total years of experience**: How many total years of professional work experience does this person have?
- **Years in KSA**: How many years have they worked in Saudi Arabia (KSA)?
- **Years in other GCC countries**: How many years in UAE, Qatar, Bahrain, Kuwait, or Oman (excluding KSA)?
- **Years in construction industry**: How many years in the construction / building / infrastructure sector?

If the CV does not mention a specific region or industry, respond with "Not mentioned".

## CV TO EVALUATE
Filename: ${filename}

${cvText}

## INSTRUCTIONS

Analyze the CV and return a JSON object with this EXACT structure:

{
  "name": "Candidate's full name from CV",
  "file": "${filename}",
  "current_role": "Their current or most recent job title",
  "fixed": {
    "total_years_experience": "X years",
    "years_in_ksa": "X years or Not mentioned",
    "years_in_gcc": "X years or Not mentioned",
    "years_in_construction": "X years or Not mentioned"
  },
  "scores": {
${scoresSchema}
  },
  "total": "<weighted average of all scores, scaled to 0-100>",
  "risk": "Low|Medium|High",
  "recommendation": "Strong Hire|Hire|Interview|Weak Fit|Reject",
  "strengths": ["strength1", "strength2", "strength3"],
  "weaknesses": ["weakness1", "weakness2", "weakness3"]
}

## TOTAL SCORE FORMULA
total = ((${totalFormula}) / ${fieldCount}) * 10
This gives a 0-100 scale. Round to one decimal.

## RECOMMENDATION TIERS
- Strong Hire: score >= 75, no scored field below 5
- Hire: score >= 60, no scored field below 4
- Interview: score >= 45, at least one scored field >= 7
- Weak Fit: score >= 30, doesn't meet Interview criteria
- Reject: score < 30 or critical gaps

## RISK LEVELS
- Low: Strong alignment across all scored fields, clear evidence
- Medium: Good in some areas but gaps in 1-2 fields
- High: Significant gaps or misaligned background

Be STRICT. Do NOT inflate scores. If information is missing, mark gaps in weaknesses and score conservatively.`;

  return { systemPrompt, userPrompt, fieldKeys };
}

module.exports = { buildScoringPrompt };
