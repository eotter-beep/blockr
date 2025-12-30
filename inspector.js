const STORAGE_KEY = "blockr.blocked.v1";

function nowIso() {
  return new Date().toISOString();
}

function hasChromeStorage() {
  return typeof chrome !== "undefined" && chrome?.storage?.local && typeof chrome.storage.local.get === "function";
}

function hasBrowserStorage() {
  return typeof browser !== "undefined" && browser?.storage?.local && typeof browser.storage.local.get === "function";
}

async function extensionStorageGet(keys) {
  if (hasBrowserStorage()) return await browser.storage.local.get(keys);
  if (hasChromeStorage())
    return await new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (result) => {
        const err = chrome.runtime?.lastError;
        if (err) return reject(err);
        resolve(result);
      });
    });
  return null;
}

async function extensionStorageSet(value) {
  if (hasBrowserStorage()) return await browser.storage.local.set(value);
  if (hasChromeStorage())
    return await new Promise((resolve, reject) => {
      chrome.storage.local.set(value, () => {
        const err = chrome.runtime?.lastError;
        if (err) return reject(err);
        resolve();
      });
    });
  return null;
}

function chromeSendMessage(message) {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome?.runtime?.sendMessage) return resolve(null);
    chrome.runtime.sendMessage(message, (response) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(err);
      resolve(response);
    });
  });
}

function browserSendMessage(message) {
  if (typeof browser === "undefined" || !browser?.runtime?.sendMessage) return Promise.resolve(null);
  return browser.runtime.sendMessage(message);
}

async function syncExtensionRules() {
  try {
    // Firefox updates from storage changes, but message is harmless.
    if (typeof browser !== "undefined") await browserSendMessage({ type: "blockr:sync" });
    if (typeof chrome !== "undefined") await chromeSendMessage({ type: "blockr:sync" });
  } catch {
    // Ignore when not running as an extension.
  }
}

function normalizeEntry(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return null;

  // Accept domains, hostnames, URLs. Store a canonical string.
  // If it's a URL, keep the origin + pathname (no query/fragment) so it's stable.
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "") || url.origin;
  } catch {
    // Not a full URL; store as-is (e.g., example.com, 192.168.0.1:8080)
    return value;
  }
}

async function readBlocked() {
  const ext = await extensionStorageGet([STORAGE_KEY]);
  if (ext) {
    const parsed = ext?.[STORAGE_KEY];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && typeof x.value === "string");
  }

  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && typeof x.value === "string");
  } catch {
    return [];
  }
}

async function writeBlocked(items) {
  const wrote = await extensionStorageSet({ [STORAGE_KEY]: items });
  if (wrote !== null) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

async function render() {
  const items = await readBlocked();
  const list = document.getElementById("blockedList");
  const empty = document.getElementById("empty");
  list.textContent = "";

  empty.style.display = items.length ? "none" : "block";

  for (const entry of items) {
    const li = document.createElement("li");

    const item = document.createElement("div");
    item.className = "item";

    const value = document.createElement("div");
    value.className = "value";
    value.textContent = entry.value;

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = entry.addedAt ? `Added ${entry.addedAt}` : "Added";

    item.appendChild(value);
    item.appendChild(meta);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      const updated = (await readBlocked()).filter((x) => x.id !== entry.id);
      await writeBlocked(updated);
      await syncExtensionRules();
      await render();
    });

    li.appendChild(item);
    li.appendChild(remove);
    list.appendChild(li);
  }
}

function setHint(message, isError = false) {
  const hint = document.getElementById("hint");
  hint.textContent = message;
  hint.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function blockCurrent() {
  const input = document.getElementById("website");
  const normalized = normalizeEntry(input.value);
  if (!normalized) {
    setHint("Enter a domain or URL to block.", true);
    input.focus();
    return;
  }

  (async () => {
    const items = await readBlocked();
    if (items.some((x) => x.value === normalized)) {
      setHint("Already blocked.", true);
      input.select();
      return;
    }

    items.unshift({
      id: crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      value: normalized,
      addedAt: nowIso()
    });
    await writeBlocked(items);
    await syncExtensionRules();
    setHint("Blocked. (Stored locally on this device.)");
    input.value = "";
    input.focus();
    await render();
  })();
}

function newConnection() {
  const input = document.getElementById("website");
  input.value = "";
  setHint("Paste a new domain or URL and click Block.");
  input.focus();
}

function boot() {
  document.getElementById("block").addEventListener("click", blockCurrent);
  document.getElementById("newtext").addEventListener("click", newConnection);
  document.getElementById("website").addEventListener("keydown", (e) => {
    if (e.key === "Enter") blockCurrent();
    if (e.key === "Escape") newConnection();
  });

  render();
  document.getElementById("website").focus();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
