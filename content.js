chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GET_SELECTION_CONTEXT") return;

  const data = collectWikipediaSelectionContext();
  sendResponse({ ok: true, data });
});

function collectWikipediaSelectionContext() {
  const host = location.hostname || "";
  const isWikipedia = host.includes("wikipedia.org");

  const selection = window.getSelection();
  const claim = selection ? selection.toString().trim() : "";

  if (!isWikipedia) {
    return {
      claim,
      source_url: "",
      is_wikipedia: false,
      citations: [],
      error: "This extension is currently Wikipedia-only."
    };
  }

  if (!selection || selection.rangeCount === 0 || !claim) {
    return {
      claim: "",
      source_url: "",
      is_wikipedia: true,
      citations: [],
      error: "No selected claim text found."
    };
  }

  const range = selection.getRangeAt(0);
  const citations = findCitationsNearSelection(range);

  // Keep backward compatibility: default source URL is first citation URL.
  const firstSource = citations.length > 0 ? citations[0].source_url : "";

  return {
    claim,
    source_url: firstSource,
    is_wikipedia: true,
    citations,
    error: citations.length ? "" : "No nearby Wikipedia citation found."
  };
}

function findCitationsNearSelection(range) {
  const baseNode =
    range.endContainer?.nodeType === Node.TEXT_NODE
      ? range.endContainer.parentElement
      : range.endContainer;

  if (!baseNode || !(baseNode instanceof Element)) return [];

  const block = baseNode.closest("p, li, dd, td") || baseNode.closest("div") || baseNode;
  if (!block) return [];

  const refs = Array.from(block.querySelectorAll("sup.reference"));
  const candidates = [];

  for (const sup of refs) {
    const citeAnchor = sup.querySelector('a[href^="#cite_note"]');
    if (!citeAnchor) continue;

    const targetId = (citeAnchor.getAttribute("href") || "").replace("#", "");
    if (!targetId) continue;

    const refLi = document.getElementById(targetId);
    if (!refLi) continue;

    const ext =
      refLi.querySelector('a.external.text[href^="http"]') ||
      refLi.querySelector('a[href^="http"]');

    const sourceUrl = normalizeHttpUrl(ext?.href || "");
    if (!sourceUrl) continue;

    const citationLabel = (sup.textContent || "").trim() || "[?]";
    const title = (ext?.textContent || "").trim() || sourceUrl;
    const domain = getDomainSafe(sourceUrl);

    candidates.push({
      citation_label: citationLabel,
      source_url: sourceUrl,
      title,
      domain,
      cite_note_id: targetId
    });
  }

  const seen = new Set();
  const unique = [];
  for (const c of candidates) {
    if (seen.has(c.source_url)) continue;
    seen.add(c.source_url);
    unique.push(c);
  }

  return unique;
}

function normalizeHttpUrl(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return "";
    return u.toString();
  } catch {
    return "";
  }
}

function getDomainSafe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}