const STORAGE_KEYS = {
  WEBHOOK_URL: "webhookUrl",
  PENDING_CLAIM: "pendingClaim",
  PENDING_SOURCE_URL: "pendingSourceUrl",
  LATEST_RESULT: "latestResult",
  LAST_ERROR: "lastError"
};

const elements = {
  webhookUrl: document.getElementById("webhookUrl"),
  claimText: document.getElementById("claimText"),
  sourceUrl: document.getElementById("sourceUrl"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  verifyBtn: document.getElementById("verifyBtn"),
  errorArea: document.getElementById("errorArea"),
  successArea: document.getElementById("successArea"),
  resultCard: document.getElementById("resultCard"),
  verdictBadge: document.getElementById("verdictBadge"),
  confidenceText: document.getElementById("confidenceText"),
  explanationText: document.getElementById("explanationText"),
  supportingPassageText: document.getElementById("supportingPassageText"),
  flagsText: document.getElementById("flagsText"),
  resultSourceUrl: document.getElementById("resultSourceUrl"),

  // Wikipedia citation picker
  citationPickerWrap: document.getElementById("citationPickerWrap"),
  citationSelect: document.getElementById("citationSelect"),
  citationMeta: document.getElementById("citationMeta")
};

init();

async function init() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.WEBHOOK_URL,
    STORAGE_KEYS.PENDING_CLAIM,
    STORAGE_KEYS.PENDING_SOURCE_URL,
    STORAGE_KEYS.LATEST_RESULT,
    STORAGE_KEYS.LAST_ERROR
  ]);

  elements.webhookUrl.value = data[STORAGE_KEYS.WEBHOOK_URL] || "";
  elements.claimText.value = data[STORAGE_KEYS.PENDING_CLAIM] || "";
  elements.sourceUrl.value = data[STORAGE_KEYS.PENDING_SOURCE_URL] || "";

  if (data[STORAGE_KEYS.LAST_ERROR]) showError(data[STORAGE_KEYS.LAST_ERROR]);
  if (data[STORAGE_KEYS.LATEST_RESULT]) renderResult(data[STORAGE_KEYS.LATEST_RESULT]);

  elements.saveSettingsBtn.addEventListener("click", onSaveSettings);
  elements.verifyBtn.addEventListener("click", onVerifyClick);

  await loadWikipediaCitationsFromActiveTab();
}

async function loadWikipediaCitationsFromActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;

    const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_SELECTION_CONTEXT" });
    if (!response?.ok || !response.data) return;

    const data = response.data;

    if (data.error && data.error.includes("Wikipedia-only")) {
      showError("Wikipedia mode: open a Wikipedia page to auto-detect citations.");
      return;
    }

    if (Array.isArray(data.citations) && data.citations.length > 0) {
      renderCitationPicker(data.citations);
      if (!elements.claimText.value && data.claim) elements.claimText.value = data.claim;
      if (!elements.sourceUrl.value) elements.sourceUrl.value = data.citations[0].source_url;
    } else if (data.claim && !elements.claimText.value) {
      elements.claimText.value = data.claim;
    }
  } catch {
    // Ignore if content script isn't available on this tab
  }
}

function renderCitationPicker(citations) {
  if (!elements.citationPickerWrap || !elements.citationSelect || !elements.citationMeta) return;

  elements.citationPickerWrap.classList.remove("hidden");
  elements.citationSelect.innerHTML = "";

  citations.forEach((c) => {
    const option = document.createElement("option");
    option.value = c.source_url;
    option.textContent = `${c.citation_label} ${c.domain}`;
    option.dataset.meta = `${c.title} (${c.source_url})`;
    elements.citationSelect.appendChild(option);
  });

  elements.citationSelect.onchange = () => {
    const selected = elements.citationSelect.options[elements.citationSelect.selectedIndex];
    elements.sourceUrl.value = selected.value;
    elements.citationMeta.textContent = selected.dataset.meta || "";
  };

  const first = elements.citationSelect.options[0];
  if (first) {
    elements.sourceUrl.value = first.value;
    elements.citationMeta.textContent = first.dataset.meta || "";
  }
}

async function onSaveSettings() {
  clearMessages();
  const webhookUrl = elements.webhookUrl.value.trim();

  if (!isValidHttpUrl(webhookUrl)) {
    showError("Webhook URL must be a valid http/https URL.");
    return;
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.WEBHOOK_URL]: webhookUrl });
  showSuccess("Settings saved.");
}

async function onVerifyClick() {
  clearMessages();

  const claim = elements.claimText.value.trim();
  const sourceUrl = elements.sourceUrl.value.trim();
  const webhookUrl = elements.webhookUrl.value.trim();

  if (!claim) return showError("Missing selected claim.");
  if (!isValidHttpUrl(sourceUrl)) return showError("Source URL must be valid.");
  if (!isValidHttpUrl(webhookUrl)) return showError("Webhook URL must be valid.");

  elements.verifyBtn.disabled = true;
  elements.verifyBtn.textContent = "Verifying...";

  await chrome.storage.local.set({
    [STORAGE_KEYS.PENDING_CLAIM]: claim,
    [STORAGE_KEYS.PENDING_SOURCE_URL]: sourceUrl,
    [STORAGE_KEYS.WEBHOOK_URL]: webhookUrl,
    [STORAGE_KEYS.LAST_ERROR]: ""
  });

  try {
    const response = await chrome.runtime.sendMessage({
      type: "RUN_VERIFICATION",
      claim,
      sourceUrl,
      webhookUrl
    });

    if (!response?.ok) throw new Error(response?.error || "Verification failed.");

    renderResult(response.result);
    showSuccess("Verification completed.");
  } catch (err) {
    const message = err?.message || "Verification failed.";
    showError(message);
    await chrome.storage.local.set({ [STORAGE_KEYS.LAST_ERROR]: message });
  } finally {
    elements.verifyBtn.disabled = false;
    elements.verifyBtn.textContent = "Verify";
  }
}

function renderResult(result) {
  const verdict = result.verdict || "CANNOT_DETERMINE";
  const emoji = result.verdict_emoji || "❓";

  elements.resultCard.classList.remove("hidden");
  elements.verdictBadge.textContent = `${emoji} ${verdict}`;
  elements.verdictBadge.className = `verdict verdict-${verdict}`;

  elements.confidenceText.textContent = result.confidence_pct || "N/A";
  elements.explanationText.textContent = result.explanation || "No explanation provided.";
  elements.supportingPassageText.textContent = result.supporting_passage || "No supporting passage returned.";
  elements.flagsText.textContent = Array.isArray(result.flags) && result.flags.length ? result.flags.join(", ") : "None";

  const url = result.source_url || "";
  elements.resultSourceUrl.textContent = url || "-";
  elements.resultSourceUrl.href = url || "#";
}

function isValidHttpUrl(value) {
  try {
    const u = new URL(value);
    return /^https?:$/.test(u.protocol);
  } catch {
    return false;
  }
}

function showError(message) {
  elements.errorArea.textContent = message;
  elements.errorArea.classList.remove("hidden");
}

function showSuccess(message) {
  elements.successArea.textContent = message;
  elements.successArea.classList.remove("hidden");
}

function clearMessages() {
  elements.errorArea.classList.add("hidden");
  elements.successArea.classList.add("hidden");
  elements.errorArea.textContent = "";
  elements.successArea.textContent = "";
}