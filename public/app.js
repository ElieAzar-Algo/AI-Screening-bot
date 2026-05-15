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
const grokApiKeyInput = document.getElementById("grokApiKey");
const geminiApiKeyInput = document.getElementById("geminiApiKey");
const fieldsContainer = document.getElementById("fieldsContainer");
const addFieldBtn = document.getElementById("addFieldBtn");
const weightBadge = document.getElementById("weightBadge");

const MIN_FIELDS = 3;
const MAX_FIELDS = 6;

const saveCredsBtn = document.getElementById("saveCredsBtn");
const editCredsBtn = document.getElementById("editCredsBtn");
const credsFields = document.getElementById("credsFields");
const credsSavedBanner = document.getElementById("credsSavedBanner");
const openaiTestBtn = document.getElementById("openaiTestBtn");
const deepseekTestBtn = document.getElementById("deepseekTestBtn");
const openaiTestStatus = document.getElementById("openaiTestStatus");
const deepseekTestStatus = document.getElementById("deepseekTestStatus");
const grokTestBtn = document.getElementById("grokTestBtn");
const grokTestStatus = document.getElementById("grokTestStatus");
const geminiTestBtn = document.getElementById("geminiTestBtn");
const geminiTestStatus = document.getElementById("geminiTestStatus");
const modelPickerCards = document.getElementById("modelPickerCards");

// --- API key test ---

const STATUS_STYLES = {
  ok:       { text: "Valid key — balance OK",              color: "text-green-600",  icon: "✓" },
  balance:  { text: "Key valid but insufficient balance",  color: "text-yellow-600", icon: "⚠" },
  invalid:  { text: "Invalid API key",                     color: "text-red-600",    icon: "✗" },
  error:    { text: "Could not connect — check key",       color: "text-red-600",    icon: "✗" },
};

function setTestStatus(statusEl, state) {
  const s = STATUS_STYLES[state];
  statusEl.className = `mt-2 text-xs font-medium flex items-center gap-1.5 ${s.color}`;
  statusEl.innerHTML = `<span>${s.icon}</span><span>${s.text}</span>`;
}

function clearTestStatus(statusEl) {
  statusEl.className = "hidden mt-2 text-xs font-medium flex items-center gap-1.5";
  statusEl.innerHTML = "";
}

async function testApiKey(provider) {
  const KEY_INPUTS = { openai: openaiApiKeyInput, deepseek: deepseekApiKeyInput, grok: grokApiKeyInput, gemini: geminiApiKeyInput };
  const TEST_BTNS   = { openai: openaiTestBtn,    deepseek: deepseekTestBtn,    grok: grokTestBtn,    gemini: geminiTestBtn };
  const TEST_STATUS = { openai: openaiTestStatus, deepseek: deepseekTestStatus, grok: grokTestStatus, gemini: geminiTestStatus };
  const keyInput = KEY_INPUTS[provider] || openaiApiKeyInput;
  const btn = TEST_BTNS[provider] || openaiTestBtn;
  const statusEl = TEST_STATUS[provider] || openaiTestStatus;

  const apiKey = keyInput.value.trim();
  if (!apiKey) {
    setTestStatus(statusEl, "invalid");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Testing…";
  clearTestStatus(statusEl);

  try {
    const res = await fetch("/api/test-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, apiKey }),
    });
    const data = await res.json();
    if (data.ok) {
      setTestStatus(statusEl, "ok");
    } else if (data.reason === "insufficient_balance") {
      setTestStatus(statusEl, "balance");
    } else {
      setTestStatus(statusEl, "invalid");
    }
  } catch {
    setTestStatus(statusEl, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Test";
  }
}

openaiTestBtn.addEventListener("click", () => testApiKey("openai"));
deepseekTestBtn.addEventListener("click", () => testApiKey("deepseek"));
grokTestBtn.addEventListener("click", () => testApiKey("grok"));
geminiTestBtn.addEventListener("click", () => testApiKey("gemini"));

openaiApiKeyInput.addEventListener("input", () => clearTestStatus(openaiTestStatus));
deepseekApiKeyInput.addEventListener("input", () => clearTestStatus(deepseekTestStatus));
grokApiKeyInput.addEventListener("input", () => clearTestStatus(grokTestStatus));
geminiApiKeyInput.addEventListener("input", () => clearTestStatus(geminiTestStatus));

function showCredsSaved() {
  credsFields.classList.add("hidden");
  credsSavedBanner.classList.remove("hidden");
  credsSavedBanner.classList.add("flex");
  editCredsBtn.classList.remove("hidden");
}

function showCredsEdit() {
  credsFields.classList.remove("hidden");
  credsSavedBanner.classList.add("hidden");
  credsSavedBanner.classList.remove("flex");
  editCredsBtn.classList.add("hidden");
}

saveCredsBtn.addEventListener("click", async () => {
  try {
    await persistSettings();
    showCredsSaved();
  } catch (err) {
    errorSection.classList.remove("hidden");
    errorMessage.textContent = err.message;
  }
});

editCredsBtn.addEventListener("click", () => {
  showCredsEdit();
});

async function loadSettings() {
  const res = await fetch("/api/settings");
  if (!res.ok) throw new Error("Failed to load local settings.");
  const settings = await res.json();
  openaiApiKeyInput.value = settings.apiKeys?.openai || "";
  deepseekApiKeyInput.value = settings.apiKeys?.deepseek || "";
  grokApiKeyInput.value = settings.apiKeys?.grok || "";
  geminiApiKeyInput.value = settings.apiKeys?.gemini || "";
  renderModelPicker(settings.apiKeys || {}, settings.provider);
  // If credentials already exist, show the saved state on load
  const hasKey = ["openai","deepseek","grok","gemini"].some((p) => (settings.apiKeys?.[p] || "").trim().length > 0);
  if (hasKey) showCredsSaved();
}

async function persistSettings() {
  const payload = {
    provider: selectedProvider(),
    apiKeys: {
      openai: openaiApiKeyInput.value.trim(),
      deepseek: deepseekApiKeyInput.value.trim(),
      grok: grokApiKeyInput.value.trim(),
      gemini: geminiApiKeyInput.value.trim(),
    },
  };
  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to save local settings.");
  renderModelPicker(payload.apiKeys, payload.provider);
}

// --- Model picker ---

const PROVIDER_META = {
  openai:   { label: "OpenAI",          model: "gpt-4.1-mini",                        free: false },
  deepseek: { label: "DeepSeek",        model: "deepseek-chat",                       free: false },
  grok:     { label: "Groq",               model: "llama-3.1-8b-instant",                 free: true  },
  gemini:   { label: "Gemini (Google)", model: "gemini-2.5-flash-lite",               free: true  },
};

function renderModelPicker(savedKeys, defaultProvider) {
  modelPickerCards.innerHTML = "";
  const available = Object.entries(PROVIDER_META).filter(([p]) => (savedKeys[p] || "").trim().length > 0);

  if (available.length === 0) {
    modelPickerCards.innerHTML = `<p class="col-span-2 text-sm text-gray-400 italic">Save at least one API key above to select a model.</p>`;
    return;
  }

  available.forEach(([providerKey, meta]) => {
    const id = `model_radio_${providerKey}`;
    const isDefault = defaultProvider ? providerKey === defaultProvider : false;
    const card = document.createElement("label");
    card.htmlFor = id;
    card.className = "flex items-start gap-3 cursor-pointer rounded-xl border-2 border-gray-200 p-4 hover:border-blue-400 transition has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50";
    card.innerHTML = `
      <input type="radio" id="${id}" name="modelPicker" value="${providerKey}" ${isDefault ? "checked" : ""}
             class="mt-0.5 accent-blue-600 flex-shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2">
          <span class="text-sm font-semibold text-gray-800">${meta.label}</span>
          ${meta.free ? `<span class="text-xs font-semibold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">Free</span>` : ""}
        </div>
        <p class="text-xs text-gray-400 mt-0.5 truncate">${meta.model}</p>
      </div>`;
    modelPickerCards.appendChild(card);
  });

  // If none matched defaultProvider, check the first card
  if (!modelPickerCards.querySelector("input[name='modelPicker']:checked")) {
    const first = modelPickerCards.querySelector("input[name='modelPicker']");
    if (first) first.checked = true;
  }
}

function selectedProvider() {
  const checked = modelPickerCards.querySelector("input[name='modelPicker']:checked");
  return checked ? checked.value : "openai";
}

function selectedApiKey() {
  const p = selectedProvider();
  const map = { openai: openaiApiKeyInput, deepseek: deepseekApiKeyInput, grok: grokApiKeyInput, gemini: geminiApiKeyInput };
  return (map[p] || openaiApiKeyInput).value.trim();
}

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
    provider: selectedProvider(),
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
