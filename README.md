# Claim Source Verifier

A Chrome extension (Manifest V3) that checks whether a cited source actually supports a claim. Highlight a sentence on Wikipedia, right-click, and get a verdict with the supporting passage.

It checks **source support**, not absolute truth.

Built for a university group project. I wrote the code: the Chrome extension and the n8n workflow.

## How it works

1. You highlight a claim on a Wikipedia page and choose **Verify selected claim** from the right-click menu.
2. The extension finds the citations in the same paragraph and takes the first one's external link as the source.
3. It sends the claim and source URL to an [n8n](https://n8n.io) webhook that you configure.
4. The workflow downloads the source, extracts its text and asks Claude whether it supports the claim.
5. The popup shows the verdict, confidence, explanation, supporting passage and any flags.

You can also paste a claim and source URL into the popup by hand.

## Accuracy

| Claims counted | Scoring | Accuracy |
| --- | --- | --- |
| All 40 scored claims | 23 correct | 57.5% |
| 32 claims with a readable source | 23 correct | 71.9% |
| 32 claims with a readable source | 23 correct, plus half credit for 7 partly correct | 82.8% |

The other 8 claims had sources the tool could not read, such as paywalled pages, sites that block bots, and books.

This was a small test, so treat the figures as a rough guide. The claim counts were reconstructed from the recorded percentages and results chart.

## Setup

You need an [n8n](https://n8n.io) instance (cloud or self-hosted) and an [Anthropic API key](https://platform.claude.com).

### 1. Import the n8n workflow

1. In n8n, create a workflow and import `n8n/claim-source-verification.json`.
2. Open the **AI Verification (Claude API)** node and add your own Anthropic credential. The workflow uses Claude Sonnet 4.6, and Anthropic bills you for each check.
3. Publish or activate the workflow, then copy the **Production URL** from the **Webhook Trigger** node. It ends in `/webhook/verify-claim`.

Keep the webhook URL private. It has no authentication, so anyone who has it can run checks on your Anthropic account.

### 2. Load the extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Open the extension popup and save your webhook URL.
4. Highlight a claim, right-click, and choose **Verify selected claim**.

## Limitations

- The workflow reads only the first 6,000 characters of a source's text, so evidence further down is missed.
- Sources that need a login, block automated requests or load their text with JavaScript may not be readable.
- In a batch, one source that fails to download stops the whole request.

## Webhook format

Request (`POST`, JSON):

```json
{
  "claim": "text of claim",
  "source_url": "https://example.com/source"
}
```

To check several claims at once, send an array of these objects, or wrap the array as `{ "claims": [...] }`. The extension itself sends one claim at a time.

The response is an array with one result per unique claim. If a claim is sent with several sources, the result uses the most supportive verdict and lists every source in `all_source_urls`.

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
| `n8n/claim-source-verification.json` | n8n workflow that performs the check |
