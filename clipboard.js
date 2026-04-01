/**
 * clipboard.js — Clipboard and feedback module for json-fmt.
 *
 * Provides clipboard operations with fallback support and
 * brief visual feedback on buttons.
 *
 * Exposes window.JsonClipboard with:
 *   copyText(text)                — Copy arbitrary text to clipboard
 *   copyJson(parsed)              — Copy full JSON (pretty-printed)
 *   copySubtree(nodeMap, path)    — Copy a subtree by JSON path
 *   showFeedback(element, message, duration) — Brief visual feedback
 */

(() => {
  'use strict';

  /**
   * Copy arbitrary text to the clipboard.
   *
   * Tries the modern Clipboard API first, then falls back to the legacy
   * execCommand approach for older browsers or restricted contexts.
   *
   * @param {string} text - The text to copy
   * @returns {Promise<void>} Resolves on success, rejects on failure
   */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }

    // Fallback: hidden textarea + execCommand
    return new Promise((resolve, reject) => {
      const textarea = document.createElement('textarea');
      textarea.value = text;

      // Move off-screen so it's invisible
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';

      document.body.appendChild(textarea);
      textarea.select();

      try {
        const success = document.execCommand('copy');
        document.body.removeChild(textarea);

        if (success) {
          resolve();
        } else {
          reject(new Error('execCommand copy returned false'));
        }
      } catch (err) {
        document.body.removeChild(textarea);
        reject(err);
      }
    });
  }

  /**
   * Copy a parsed JSON value as pretty-printed JSON text.
   *
   * @param {*} parsed - The parsed JSON value
   * @returns {Promise<void>}
   */
  function copyJson(parsed) {
    return copyText(JSON.stringify(parsed, null, 2));
  }

  /**
   * Copy a subtree of the JSON by its path.
   *
   * Looks up the node in nodeMap, serializes its originalValue, and
   * copies the result to the clipboard.
   *
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {string} path - The JSON path (e.g., "$.users[0].name")
   * @returns {Promise<void>}
   */
  function copySubtree(nodeMap, path) {
    const node = nodeMap.get(path);

    if (!node) {
      return Promise.reject(new Error(`No node found for path: ${path}`));
    }

    return copyText(JSON.stringify(node.originalValue, null, 2));
  }

  /**
   * Show brief visual feedback on an element (e.g., "Copied!" on a button).
   *
   * Saves the element's current text, replaces it with the message, adds
   * the .jf-btn-active class, then restores everything after the duration.
   *
   * @param {HTMLElement} element - The element to show feedback on
   * @param {string} message - The feedback message (e.g., "Copied!")
   * @param {number} [duration=1500] - Duration in milliseconds
   */
  function showFeedback(element, message, duration) {
    if (duration === undefined) {
      duration = 1500;
    }

    const originalText = element.textContent;
    element.textContent = message;
    element.classList.add('jf-btn-active');

    setTimeout(() => {
      element.textContent = originalText;
      element.classList.remove('jf-btn-active');
    }, duration);
  }

  // Expose on window for content script access
  window.JsonClipboard = {
    copyText,
    copyJson,
    copySubtree,
    showFeedback,
  };
})();
