/**
 * popup.js — Popup script for json-fmt extension.
 *
 * Handles theme selection (Light / Dark / Auto) and displays extension info.
 */

(() => {
  'use strict';

  /**
   * Initialize the popup: display version and set up theme buttons.
   */
  function init() {
    // Display the extension version
    const versionEl = document.querySelector('.jf-popup-version');
    if (versionEl) {
      const manifest = chrome.runtime.getManifest();
      versionEl.textContent = `v${manifest.version}`;
    }

    // Load current theme preference and highlight the active button
    chrome.storage.local.get('jf-theme', (result) => {
      const saved = result['jf-theme'];
      highlightActiveButton(saved || 'auto');
    });

    // Set up theme button click handlers
    const buttons = document.querySelectorAll('.jf-popup-btn[data-theme]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.theme;

        if (theme === 'auto') {
          // Remove explicit preference — content script will use OS default
          chrome.storage.local.remove('jf-theme');
        } else {
          chrome.storage.local.set({ 'jf-theme': theme });
        }

        highlightActiveButton(theme);

        // Notify the active tab to update its theme
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
              type: 'theme-change',
              theme: theme,
            }).catch(() => {
              // Tab doesn't have content script — that's fine
            });
          }
        });
      });
    });
  }

  /**
   * Highlight the active theme button.
   *
   * @param {string} activeTheme - The active theme ('light', 'dark', or 'auto')
   */
  function highlightActiveButton(activeTheme) {
    const buttons = document.querySelectorAll('.jf-popup-btn[data-theme]');
    buttons.forEach((btn) => {
      if (btn.dataset.theme === activeTheme) {
        btn.classList.add('jf-popup-btn-active');
      } else {
        btn.classList.remove('jf-popup-btn-active');
      }
    });
  }

  // Initialize when DOM is ready
  document.addEventListener('DOMContentLoaded', init);
})();
