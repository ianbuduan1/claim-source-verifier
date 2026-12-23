const MENU_ID = "verify-selected-claim";
const STORAGE_KEYS = {
  WEBHOOK_URL: "webhookUrl",
  PENDING_CLAIM: "pendingClaim",
  PENDING_SOURCE_URL: "pendingSourceUrl",
  LATEST_RESULT: "latestResult",
  LAST_ERROR: "lastError"
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Verify selected claim",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  const selectedText = (info.selectionText || "").trim();
  if (!selectedText) {
    await setError("No selected text found. Highlight a claim first.");
    await openPopupSafe();
    return;
  }

  await clearError();
  const context = await getSelectionContextFromTab(tab?.id);

  const claim = (context?.claim || selectedText).trim();
  const sourceUrl = (context?.source_url || "").trim();

  await chrome.storage.local.set({
    [STORAGE_KEYS.PENDING_CLAIM]: claim,
    [STORAGE_KEYS.PENDING_SOURCE_URL]: sourceUrl
  });

  const { [STORAGE_KEYS.WEBHOOK_URL]: webhookUrl } = await chrome.storage.local.get(
    STORAGE_KEYS.WEBHOOK_URL
  );

  if (webhookUrl && sourceUrl) {
    await runVerification({ claim, sourceUrl, webhookUrl });
  } else {
    if (!webhookUrl) {
      await setError("Webhook URL is not configured. Set it in the popup settings.");
    } else if (!sourceUrl) {
      await setError("No source URL detected. Paste one manually in the popup.");
    }
  }

  await openPopupSafe();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "RUN_VERIFICATION") {
    runVerification({
      claim: message.claim,
      sourceUrl: message.sourceUrl,
      webhookUrl: message.webhookUrl
    })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: err.message || "Verification failed." }));
    return true;
  }
});

async function runVerification({ claim, sourceUrl, webhookUrl }) {
  const cleanClaim = (claim || "").trim();
  const cleanSourceUrl = (sourceUrl || "").trim();
  const cleanWebhookUrl = (webhookUrl || "").trim();

  if (!cleanClaim) throw new Error("Missing selected claim text.");
  if (!cleanSourceUrl) throw new Error("Missing source URL.");
  if (!cleanWebhookUrl) throw new Error("Missing webhook URL.");

  try {
    const s = new URL(cleanSourceUrl);
    const w = new URL(cleanWebhookUrl);
    if (!/^https?:$/.test(s.protocol) || !/^https?:$/.test(w.protocol)) {
      throw new Error("Only http/https URLs are allowed.");
    }
  } catch {
    throw new Error("Invalid source URL or webhook URL.");
  }

  const payload = { claim: cleanClaim, source_url: cleanSourceUrl };

  let response;
  try {
    response = await fetch(cleanWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error("Could not reach n8n webhook. Is your server running?");
  }

  if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}.`);

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Webhook response was not valid JSON.");
  }

  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result !== "object") {
    throw new Error("Unexpected webhook response format.");
  }

  const normalized = {
    claim: result.claim ?? cleanClaim,
    source_url: result.source_url ?? cleanSourceUrl,
    verdict: result.verdict ?? "CANNOT_DETERMINE",
    verdict_emoji: result.verdict_emoji ?? "❓",
    confidence: result.confidence ?? null,
    confidence_pct: result.confidence_pct ?? "N/A",
    supporting_passage: result.supporting_passage ?? "",
    explanation: result.explanation ?? "",
    flags: Array.isArray(result.flags) ? result.flags : [],
    timestamp: result.timestamp ?? new Date().toISOString()
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.LATEST_RESULT]: normalized,
    [STORAGE_KEYS.LAST_ERROR]: ""
  });

  return normalized;
}

async function getSelectionContextFromTab(tabId) {
  if (!tabId) return null;
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "GET_SELECTION_CONTEXT" });
    return response?.ok ? response.data : null;
  } catch {
    return null;
  }
}

async function openPopupSafe() {
  try {
    await chrome.action.openPopup();
  } catch {}
}

async function setError(message) {
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_ERROR]: message || "Unknown error." });
}

async function clearError() {
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_ERROR]: "" });
}