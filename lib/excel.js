const ExcelJS = require("exceljs");

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F5496" } };
const HEADER_FONT = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
const THIN_BORDER = {
  top: { style: "thin" }, bottom: { style: "thin" },
  left: { style: "thin" }, right: { style: "thin" },
};
const REC_FILLS = {
  "Strong Hire": { type: "pattern", pattern: "solid", fgColor: { argb: "FFC6EFCE" } },
  Hire: { type: "pattern", pattern: "solid", fgColor: { argb: "FFDDEBF7" } },
  Interview: { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } },
  "Weak Fit": { type: "pattern", pattern: "solid", fgColor: { argb: "FFFCE4D6" } },
  Reject: { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4CCCC" } },
};

function styleRow(row, colCount, fill) {
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    if (fill) cell.fill = fill;
    cell.font = fill === HEADER_FILL ? HEADER_FONT : undefined;
    cell.alignment = fill === HEADER_FILL
      ? { horizontal: "center", wrapText: true }
      : { wrapText: true, vertical: "top" };
    cell.border = THIN_BORDER;
  }
}

function autoWidth(sheet) {
  sheet.columns.forEach((col) => {
    let max = 10;
    col.eachCell({ includeEmpty: false }, (cell) => {
      const len = cell.value ? String(cell.value).length : 0;
      if (len > max) max = len;
    });
    col.width = Math.min(max + 2, 40);
  });
}

function toFieldKey(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function writeMainSheet(sheet, candidates, scoringFields) {
  const fieldKeys = scoringFields.map((f) => toFieldKey(f.name));

  const headers = [
    "Rank",
    "Candidate Name",
    "Total Score (/100)",
    ...scoringFields.map((f) => `${f.name} (0-10)`),
    "Total Yrs Experience",
    "Years in KSA",
    "Years in GCC",
    "Years in Construction",
    "Risk Level",
    "Recommendation",
    "Key Strengths",
    "Key Weaknesses",
  ];

  const headerRow = sheet.addRow(headers);
  styleRow(headerRow, headers.length, HEADER_FILL);

  const sorted = [...candidates].sort((a, b) => (b.total || 0) - (a.total || 0));

  sorted.forEach((c, i) => {
    const scores = c.scores || {};
    const fixed = c.fixed || {};

    const rowData = [
      i + 1,
      c.name || "Unknown",
      c.total || 0,
      ...fieldKeys.map((k) => scores[k] ?? 0),
      fixed.total_years_experience || "N/A",
      fixed.years_in_ksa || "N/A",
      fixed.years_in_gcc || "N/A",
      fixed.years_in_construction || "N/A",
      c.risk || "N/A",
      c.recommendation || "N/A",
      (c.strengths || []).join("; "),
      (c.weaknesses || []).join("; "),
    ];

    const row = sheet.addRow(rowData);
    const recFill = REC_FILLS[c.recommendation];
    for (let col = 1; col <= headers.length; col++) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      cell.alignment = { wrapText: true, vertical: "top" };
      if (recFill) cell.fill = recFill;
    }
  });

  autoWidth(sheet);
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: sorted.length + 1, column: headers.length },
  };
}

function writeSummarySheet(sheet, candidates, roleName, scoringFields) {
  const titleRow = sheet.addRow([`CV Screening Summary — ${roleName}`]);
  sheet.mergeCells("A1:D1");
  titleRow.getCell(1).font = { bold: true, size: 14, color: { argb: "FF2F5496" } };
  sheet.addRow([]);

  // Pool stats
  sheet.addRow(["POOL OVERVIEW"]).getCell(1).font = { bold: true, size: 12 };
  const statsHdr = sheet.addRow(["Metric", "Value"]);
  for (let c = 1; c <= 2; c++) {
    statsHdr.getCell(c).fill = HEADER_FILL;
    statsHdr.getCell(c).font = HEADER_FONT;
    statsHdr.getCell(c).border = THIN_BORDER;
  }
  const totals = candidates.map((c) => c.total || 0);
  const avg = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;
  sheet.addRow(["Total candidates", candidates.length]);
  sheet.addRow(["Average score", avg.toFixed(1)]);
  sheet.addRow(["Scoring fields", scoringFields.map((f) => f.name).join(", ")]);

  sheet.addRow([]);
  sheet.addRow([]);

  // Top 5
  const top5 = [...candidates].sort((a, b) => (b.total || 0) - (a.total || 0)).slice(0, 5);
  sheet.addRow(["TOP 5 CANDIDATES"]).getCell(1).font = { bold: true, size: 12 };
  const topHdr = sheet.addRow(["Rank", "Name", "Score", "Recommendation"]);
  for (let c = 1; c <= 4; c++) {
    topHdr.getCell(c).fill = HEADER_FILL;
    topHdr.getCell(c).font = HEADER_FONT;
    topHdr.getCell(c).border = THIN_BORDER;
  }
  top5.forEach((c, i) => {
    sheet.addRow([i + 1, c.name, c.total || 0, c.recommendation || "N/A"]);
  });

  sheet.addRow([]);
  sheet.addRow([]);

  // Recommendation distribution
  sheet.addRow(["RECOMMENDATION DISTRIBUTION"]).getCell(1).font = { bold: true, size: 12 };
  const distHdr = sheet.addRow(["Recommendation", "Count"]);
  for (let c = 1; c <= 2; c++) {
    distHdr.getCell(c).fill = HEADER_FILL;
    distHdr.getCell(c).font = HEADER_FONT;
    distHdr.getCell(c).border = THIN_BORDER;
  }
  ["Strong Hire", "Hire", "Interview", "Weak Fit", "Reject"].forEach((tier) => {
    const count = candidates.filter((c) => c.recommendation === tier).length;
    sheet.addRow([tier, count]);
  });

  autoWidth(sheet);
}

async function generateReport({ scores, roleName, scoringFields, outputPath }) {
  const wb = new ExcelJS.Workbook();

  const ws1 = wb.addWorksheet("Screening Results");
  writeMainSheet(ws1, scores, scoringFields);

  const ws2 = wb.addWorksheet("Summary Insights");
  writeSummarySheet(ws2, scores, roleName, scoringFields);

  await wb.xlsx.writeFile(outputPath);
}

module.exports = { generateReport };
