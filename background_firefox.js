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

async function loadBlockedHosts() {
  const result = await browser.storage.local.get([STORAGE_KEY]);
  const list = Array.isArray(result?.[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
  const hosts = [];
  for (const entry of list) {
    const host = hostFromValue(entry?.value);
    if (host) hosts.push(host);
  }
  blockedHosts = Array.from(new Set(hosts));
}

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    try {
      const url = new URL(details.url);
      const host = url.hostname;
      if (!blockedHosts.length) return {};

      for (const blocked of blockedHosts) {
        if (matchHost(host, blocked)) {
          return { redirectUrl: browser.runtime.getURL("blocked.html") };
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

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (!changes[STORAGE_KEY]) return;
  loadBlockedHosts().catch(() => { });
});

browser.runtime.onInstalled.addListener(() => {
  loadBlockedHosts().catch(() => { });
});

browser.runtime.onStartup.addListener(() => {
  loadBlockedHosts().catch(() => { });
});

async function openInspectorTab() {
  const url = browser.runtime.getURL("inspector.html");
  const tabs = await browser.tabs.query({ url });
  if (tabs?.length) {
    const tab = tabs[0];
    await browser.tabs.update(tab.id, { active: true });
    if (tab.windowId != null) await browser.windows.update(tab.windowId, { focused: true });
    return;
  }
  await browser.tabs.create({ url });
}

browser.browserAction.onClicked.addListener(() => {
  openInspectorTab().catch(() => { });
});
