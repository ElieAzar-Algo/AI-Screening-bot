const form = document.getElementById("screenForm");
const submitBtn = document.getElementById("submitBtn");
const progressSection = document.getElementById("progressSection");
const progressBar = document.getElementById("progressBar");
const progressStage = document.getElementById("progressStage");
const progressMessage = document.getElementById("progressMessage");
const resultSection = document.getElementById("resultSection");
const resultInfo = document.getElementById("resultInfo");
const downloadLink = document.getElementById("downloadLink");
const errorSection = document.getElementById("errorSection");
const errorMessage = document.getElementById("errorMessage");
const providerSelect = document.getElementById("providerSelect");
const openaiApiKeyInput = document.getElementById("openaiApiKey");
const deepseekApiKeyInput = document.getElementById("deepseekApiKey");
const fieldsContainer = document.getElementById("fieldsContainer");
const addFieldBtn = document.getElementById("addFieldBtn");
const weightBadge = document.getElementById("weightBadge");

const MIN_FIELDS = 3;
const MAX_FIELDS = 6;
let saveSettingsTimer = null;

async function loadSettings() {
  const res = await fetch("/api/settings");
  if (!res.ok) throw new Error("Failed to load local settings.");
  const settings = await res.json();
  providerSelect.value = settings.provider === "deepseek" ? "deepseek" : "openai";
  openaiApiKeyInput.value = settings.apiKeys?.openai || "";
  deepseekApiKeyInput.value = settings.apiKeys?.deepseek || "";
}

async function persistSettings() {
  const payload = {
    provider: providerSelect.value === "deepseek" ? "deepseek" : "openai",
    apiKeys: {
      openai: openaiApiKeyInput.value.trim(),
      deepseek: deepseekApiKeyInput.value.trim(),
    },
  };
  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to save local settings.");
}

function queuePersistSettings() {
  if (saveSettingsTimer) clearTimeout(saveSettingsTimer);
  saveSettingsTimer = setTimeout(async () => {
    try {
      await persistSettings();
    } catch (err) {
      errorSection.classList.remove("hidden");
      errorMessage.textContent = err.message;
    }
  }, 300);
}

function selectedApiKey() {
  return providerSelect.value === "deepseek"
    ? deepseekApiKeyInput.value.trim()
    : openaiApiKeyInput.value.trim();
}

providerSelect.addEventListener("change", queuePersistSettings);
openaiApiKeyInput.addEventListener("input", queuePersistSettings);
deepseekApiKeyInput.addEventListener("input", queuePersistSettings);

// --- Dynamic scoring fields ---

function createFieldRow(index, removable) {
  const div = document.createElement("div");
  div.className = "scoring-field flex items-start gap-3";
  div.dataset.index = index;
  div.innerHTML = `
    <span class="mt-2.5 text-sm font-semibold text-gray-400 w-6 text-right flex-shrink-0">${index + 1}.</span>
    <div class="flex-1 grid grid-cols-2 gap-3">
      <input type="text" placeholder="Field name (e.g. Technical Skills)" 
             class="field-name px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition text-sm" />
      <input type="text" placeholder="Description (optional)" 
             class="field-desc px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition text-sm" />
    </div>
    ${removable
      ? `<button type="button" class="remove-field-btn mt-2.5 text-gray-400 hover:text-red-500 transition" title="Remove field">
           <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
         </button>`
      : `<div class="w-5 flex-shrink-0"></div>`}
  `;
  return div;
}

function refreshFields() {
  const fields = fieldsContainer.querySelectorAll(".scoring-field");
  const count = fields.length;

  // Update numbering
  fields.forEach((f, i) => {
    f.querySelector("span").textContent = `${i + 1}.`;
    f.dataset.index = i;
  });

  // Update weight badge
  const weightPct = Math.round(100 / count);
  weightBadge.textContent = `${weightPct}% each`;

  // Toggle add button
  addFieldBtn.style.display = count >= MAX_FIELDS ? "none" : "";
}

function initFields() {
  fieldsContainer.innerHTML = "";
  for (let i = 0; i < MIN_FIELDS; i++) {
    fieldsContainer.appendChild(createFieldRow(i, false));
  }
  refreshFields();
}

addFieldBtn.addEventListener("click", () => {
  const count = fieldsContainer.querySelectorAll(".scoring-field").length;
  if (count >= MAX_FIELDS) return;
  fieldsContainer.appendChild(createFieldRow(count, true));
  refreshFields();
});

fieldsContainer.addEventListener("click", (e) => {
  const btn = e.target.closest(".remove-field-btn");
  if (!btn) return;
  const row = btn.closest(".scoring-field");
  const count = fieldsContainer.querySelectorAll(".scoring-field").length;
  if (count <= MIN_FIELDS) return;
  row.remove();
  refreshFields();
});

initFields();
loadSettings().catch((err) => {
  errorSection.classList.remove("hidden");
  errorMessage.textContent = err.message;
});

// --- SSE progress ---
let eventSource = null;

function connectSSE() {
  if (eventSource) eventSource.close();
  eventSource = new EventSource("/api/progress");

  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    progressSection.classList.remove("hidden");

    if (data.stage === "extracting") {
      progressStage.textContent = "Extracting";
      progressBar.style.width = "10%";
      progressMessage.textContent = data.message;
    } else if (data.stage === "scoring") {
      progressStage.textContent = "Scoring";
      const pct = data.total ? Math.round((data.done / data.total) * 80) + 10 : 50;
      progressBar.style.width = pct + "%";
      progressMessage.textContent = data.message;
    } else if (data.stage === "generating") {
      progressStage.textContent = "Generating";
      progressBar.style.width = "95%";
      progressMessage.textContent = data.message;
    } else if (data.stage === "done") {
      progressStage.textContent = "Done";
      progressBar.style.width = "100%";
      progressBar.classList.remove("bg-blue-600");
      progressBar.classList.add("bg-green-500");
      progressMessage.textContent = data.message;
      resultSection.classList.remove("hidden");
      downloadLink.href = data.downloadUrl;
      resultInfo.textContent = "Click to download your scored Excel report.";
      submitBtn.disabled = false;
      submitBtn.textContent = "Start Screening";
      eventSource.close();
    } else if (data.stage === "error") {
      progressStage.textContent = "Error";
      progressBar.classList.remove("bg-blue-600");
      progressBar.classList.add("bg-red-500");
      progressMessage.textContent = data.message;
      submitBtn.disabled = false;
      submitBtn.textContent = "Start Screening";
      eventSource.close();
    }
  };
}

// --- Form submission ---
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  resultSection.classList.add("hidden");
  errorSection.classList.add("hidden");
  progressBar.style.width = "0%";
  progressBar.classList.remove("bg-green-500", "bg-red-500");
  progressBar.classList.add("bg-blue-600");
  submitBtn.disabled = true;
  submitBtn.textContent = "Screening in progress...";
  try {
    await persistSettings();
  } catch (err) {
    errorSection.classList.remove("hidden");
    errorMessage.textContent = err.message;
    submitBtn.disabled = false;
    submitBtn.textContent = "Start Screening";
    return;
  }

  // Collect dynamic scoring fields
  const fieldRows = fieldsContainer.querySelectorAll(".scoring-field");
  const scoringFields = [];
  let valid = true;

  fieldRows.forEach((row) => {
    const name = row.querySelector(".field-name").value.trim();
    const desc = row.querySelector(".field-desc").value.trim();
    if (!name) {
      valid = false;
      row.querySelector(".field-name").classList.add("border-red-400");
    } else {
      row.querySelector(".field-name").classList.remove("border-red-400");
      scoringFields.push({ name, description: desc });
    }
  });

  if (!valid) {
    errorSection.classList.remove("hidden");
    errorMessage.textContent = "All scoring field names are required.";
    submitBtn.disabled = false;
    submitBtn.textContent = "Start Screening";
    return;
  }

  connectSSE();

  const payload = {
    roleName: document.getElementById("roleName").value,
    roleText: document.getElementById("roleText").value,
    scoringFields,
    cvFolderPath: document.getElementById("cvFolderPath").value,
    provider: providerSelect.value,
    apiKey: selectedApiKey(),
  };

  try {
    const res = await fetch("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      errorSection.classList.remove("hidden");
      errorMessage.textContent = data.error || "Something went wrong.";
      submitBtn.disabled = false;
      submitBtn.textContent = "Start Screening";
    }
  } catch (err) {
    errorSection.classList.remove("hidden");
    errorMessage.textContent = err.message;
    submitBtn.disabled = false;
    submitBtn.textContent = "Start Screening";
  }
});
