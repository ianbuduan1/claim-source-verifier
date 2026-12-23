# Claim Source Verifier

A Chrome extension (Manifest V3) that checks whether a cited source actually supports a claim. Highlight a sentence on Wikipedia, right-click, and get a verdict with the supporting passage.

It checks **source support**, not absolute truth.

## How it works

1. You highlight a claim on a Wikipedia page and choose **Verify selected claim** from the right-click menu.
2. The extension finds the citations in the same paragraph and takes the first one's external link as the source.
3. It sends the claim and source URL to an [n8n](https://n8n.io) webhook that you configure.
4. The popup shows the verdict, confidence, explanation, supporting passage and any flags.

You can also paste a claim and source URL into the popup by hand.

## Accuracy

| Scoring | Accuracy |
| --- | --- |
| Original (exact matches only) | 57.5% |
| Adjusted (with partial credit) | 82.8% |

## Setup

You need an n8n webhook that accepts the request below. The n8n workflow is not included in this repository.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Open the extension popup and save your webhook URL.
4. Highlight a claim, right-click, and choose **Verify selected claim**.

## Webhook format

Request (`POST`, JSON):

```json
{
  "claim": "text of claim",
  "source_url": "https://example.com/source"
}
```

Response fields the extension reads:

| Field | Meaning |
| --- | --- |
| `verdict` | `SUPPORTED`, `PARTIALLY_SUPPORTED`, `NOT_SUPPORTED` or `CANNOT_DETERMINE` |
| `verdict_emoji` | Emoji shown beside the verdict |
| `confidence_pct` | Confidence as display text |
| `explanation` | Why the verdict was given |
| `supporting_passage` | Relevant text from the source |
| `flags` | List of warnings |

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension configuration |
| `background.js` | Right-click menu and webhook requests |
| `content.js` | Finds Wikipedia citations near the selection |
| `popup.html`, `popup.js`, `styles.css` | Popup interface |
