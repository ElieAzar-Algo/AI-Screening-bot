const fs = require("fs");
const path = require("path");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");

function guessName(filename) {
  let name = path.parse(filename).name;
  // Strip common suffixes and noise
  name = name
    .replace(/[-_]?(CV|Resume|cv|resume)/gi, "")
    .replace(/\(\d+\)/g, "")
    .replace(/[-_]\d{5,}/g, "")
    .replace(/\d{4,}/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return name || filename;
}

async function extractPDF(filePath) {
  const buffer = fs.readFileSync(filePath);
  try {
    const data = await pdfParse(buffer);
    return data.text || "";
  } catch {
    return `[Error extracting PDF: ${path.basename(filePath)}]`;
  }
}

async function extractDOCX(filePath) {
  try {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value || "";
  } catch {
    return `[Error extracting DOCX: ${path.basename(filePath)}]`;
  }
}

async function extractCVs(folderPath) {
  // Strip surrounding quotes that users may paste from Explorer (e.g. "C:\path\to\folder")
  const cleanedPath = folderPath.trim().replace(/^["']|["']$/g, "").trim();
  const resolvedPath = path.resolve(cleanedPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Folder not found: ${resolvedPath}`);
  }

  const files = fs.readdirSync(resolvedPath);
  const supported = files.filter((f) => {
    const ext = path.extname(f).toLowerCase();
    return ext === ".pdf" || ext === ".docx";
  });

  const results = [];
  for (const file of supported) {
    const filePath = path.join(resolvedPath, file);
    const ext = path.extname(file).toLowerCase();
    let text = "";

    if (ext === ".pdf") {
      text = await extractPDF(filePath);
    } else if (ext === ".docx") {
      text = await extractDOCX(filePath);
    }

    results.push({
      filename: file,
      text,
      candidateName: guessName(file),
      chars: text.length,
    });
  }

  return results;
}

module.exports = { extractCVs };
