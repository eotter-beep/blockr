const STORAGE_KEY = "blockr.blocked.v1";

function hostFromValue(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    return url.hostname || null;
  } catch {
    const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
    const host = withoutScheme.split("/")[0].trim();
    return host || null;
  }
}

function matchHost(host, blockedHost) {
  if (!host || !blockedHost) return false;
  if (host === blockedHost) return true;
  return host.endsWith(`.${blockedHost}`);
}

let blockedHosts = [];

function loadBlockedHosts(callback) {
  chrome.storage.local.get([STORAGE_KEY], (result) => {
    const list = Array.isArray(result?.[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
    const hosts = [];
    for (const entry of list) {
      const host = hostFromValue(entry?.value);
      if (host) hosts.push(host);
    }
    blockedHosts = Array.from(new Set(hosts));
    callback?.();
  });
}

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    try {
      const url = new URL(details.url);
      const host = url.hostname;
      if (!blockedHosts.length) return {};

      for (const blocked of blockedHosts) {
        if (matchHost(host, blocked)) {
          return { redirectUrl: chrome.runtime.getURL("blocked.html") };
        }
      }
      return {};
    } catch {
      return {};
    }
  },
  { urls: ["<all_urls>"], types: ["main_frame"] },
  ["blocking"]
);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (!changes[STORAGE_KEY]) return;
  loadBlockedHosts();
});

chrome.runtime.onInstalled.addListener(() => loadBlockedHosts());
chrome.runtime.onStartup.addListener(() => loadBlockedHosts());

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "blockr:sync") return;
  loadBlockedHosts(() => sendResponse({ ok: true }));
  return true;
});

function openInspectorTab() {
  const url = chrome.runtime.getURL("inspector.html");
  chrome.tabs.query({ url }, (tabs) => {
    const existing = Array.isArray(tabs) && tabs[0];
    if (existing?.id != null) {
      chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId != null) chrome.windows.update(existing.windowId, { focused: true });
      return;
    }
    chrome.tabs.create({ url });
  });
}

chrome.browserAction.onClicked.addListener(() => {
  openInspectorTab();
});
