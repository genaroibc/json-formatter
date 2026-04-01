/**
 * background.js — Service worker for json-fmt
 *
 * Detects JSON responses via Content-Type headers and notifies content scripts.
 * Maintains a set of tab IDs confirmed to be serving JSON.
 */

const JSON_MIME_PATTERN = /^application\/(?:json|ld\+json|hal\+json|vnd\.[a-z0-9.+-]*\+json)|^text\/json/i;

/** Set of tab IDs that have been confirmed as serving JSON content */
const jsonTabs = new Set();

/**
 * Listen for completed HTTP responses on main_frame navigations.
 * When a JSON Content-Type is detected, record the tab and notify it.
 */
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    // Only care about top-level document requests
    if (details.type !== 'main_frame') return;

    const contentTypeHeader = (details.responseHeaders || []).find(
      (h) => h.name.toLowerCase() === 'content-type'
    );

    if (!contentTypeHeader || !contentTypeHeader.value) return;

    const contentType = contentTypeHeader.value.split(';')[0].trim();

    if (JSON_MIME_PATTERN.test(contentType)) {
      jsonTabs.add(details.tabId);

      // Notify the content script (it may not be ready yet, so errors are expected)
      chrome.tabs.sendMessage(details.tabId, { type: 'json-detected' }).catch(() => {
        // Content script not yet injected — it will poll via 'is-json?'
      });
    }
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

/**
 * Handle messages from content scripts.
 * Responds to 'is-json?' polling with whether this tab was detected as JSON.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'is-json?' && sender.tab) {
    const tabId = sender.tab.id;
    const isJson = jsonTabs.has(tabId);

    // Clean up after responding — the content script only needs to know once
    if (isJson) {
      jsonTabs.delete(tabId);
    }

    sendResponse({ isJson });
  }

  // Return false — we respond synchronously
  return false;
});

/**
 * Clean up when tabs are closed to prevent memory leaks.
 */
chrome.tabs.onRemoved.addListener((tabId) => {
  jsonTabs.delete(tabId);
});
