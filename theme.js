/**
 * theme.js — Theme management for json-fmt.
 *
 * Handles light/dark theme toggling with persistence via chrome.storage.local.
 * Supports automatic detection via prefers-color-scheme media query.
 *
 * Exposes window.JsonTheme with:
 *   init(rootEl)   — Initialize theme from storage or OS preference
 *   toggle(rootEl) — Toggle between light and dark themes
 */

(() => {
  'use strict';

  /** Media query for OS dark mode preference */
  const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');

  /** Track whether we're in "auto" mode (following OS preference) */
  let isAutoMode = true;

  /** Reference to the root element for media query listener updates */
  let activeRootEl = null;

  /**
   * Apply a theme to the root element.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   * @param {'light'|'dark'} theme - The theme to apply
   */
  function applyTheme(rootEl, theme) {
    rootEl.dataset.theme = theme;

    // Update the theme toggle button emoji
    const toggleBtn = rootEl.querySelector('#jf-theme-toggle');
    if (toggleBtn) {
      toggleBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
    }
  }

  /**
   * Get the OS-preferred theme.
   *
   * @returns {'light'|'dark'}
   */
  function getOsTheme() {
    return darkModeQuery.matches ? 'dark' : 'light';
  }

  /**
   * Handle OS theme preference changes (only applies in auto mode).
   */
  function onOsThemeChange() {
    if (isAutoMode && activeRootEl) {
      applyTheme(activeRootEl, getOsTheme());
    }
  }

  /**
   * Initialize theme from stored preference or OS default.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   */
  function init(rootEl) {
    activeRootEl = rootEl;

    // Listen for OS preference changes
    darkModeQuery.addEventListener('change', onOsThemeChange);

    // Try to load saved preference from storage
    try {
      chrome.storage.local.get('jf-theme', (result) => {
        const savedTheme = result['jf-theme'];

        if (savedTheme === 'light' || savedTheme === 'dark') {
          // User has an explicit preference — use it
          isAutoMode = false;
          applyTheme(rootEl, savedTheme);
        } else {
          // No saved preference — use OS default (auto mode)
          isAutoMode = true;
          applyTheme(rootEl, getOsTheme());
        }
      });
    } catch (e) {
      // Storage not available (e.g., running outside extension context)
      isAutoMode = true;
      applyTheme(rootEl, getOsTheme());
    }
  }

  /**
   * Toggle between light and dark themes.
   * Persists the choice to chrome.storage.local and disables auto mode.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   */
  function toggle(rootEl) {
    const current = rootEl.dataset.theme || 'light';
    const next = current === 'light' ? 'dark' : 'light';

    // User is making an explicit choice — leave auto mode
    isAutoMode = false;

    applyTheme(rootEl, next);

    // Persist the preference
    try {
      chrome.storage.local.set({ 'jf-theme': next });
    } catch (e) {
      // Storage not available — theme still toggles, just won't persist
    }
  }

  // Listen for theme-change messages from the popup
  try {
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type !== 'theme-change' || !activeRootEl) return;

      const theme = message.theme;

      if (theme === 'auto') {
        isAutoMode = true;
        applyTheme(activeRootEl, getOsTheme());
      } else if (theme === 'light' || theme === 'dark') {
        isAutoMode = false;
        applyTheme(activeRootEl, theme);
      }
    });
  } catch (e) {
    // Extension context not available
  }

  // Expose on window for content script access
  window.JsonTheme = {
    init,
    toggle,
  };
})();
