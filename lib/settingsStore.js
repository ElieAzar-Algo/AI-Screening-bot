const fs = require("fs/promises");
const path = require("path");

const SETTINGS_DIR = path.join(__dirname, "..", "config");
const SETTINGS_FILE = path.join(SETTINGS_DIR, "local-settings.json");

const DEFAULT_SETTINGS = {
  provider: "openai",
  apiKeys: {
    openai: "",
    deepseek: "",
  },
};

async function ensureSettingsFile() {
  await fs.mkdir(SETTINGS_DIR, { recursive: true });
  try {
    await fs.access(SETTINGS_FILE);
  } catch {
    await fs.writeFile(SETTINGS_FILE, JSON.stringify(DEFAULT_SETTINGS, null, 2), "utf8");
  }
}

async function readSettings() {
  await ensureSettingsFile();
  const raw = await fs.readFile(SETTINGS_FILE, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  return {
    provider: parsed.provider === "deepseek" ? "deepseek" : "openai",
    apiKeys: {
      openai: parsed.apiKeys?.openai || "",
      deepseek: parsed.apiKeys?.deepseek || "",
    },
  };
}

async function writeSettings(nextSettings = {}) {
  const current = await readSettings();
  const merged = {
    provider: nextSettings.provider === "deepseek" ? "deepseek" : current.provider,
    apiKeys: {
      openai: nextSettings.apiKeys?.openai ?? current.apiKeys.openai,
      deepseek: nextSettings.apiKeys?.deepseek ?? current.apiKeys.deepseek,
    },
  };
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(merged, null, 2), "utf8");
  return merged;
}

module.exports = {
  readSettings,
  writeSettings,
  SETTINGS_FILE,
};
