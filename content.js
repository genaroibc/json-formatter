/**
 * content.js — Orchestrator for json-fmt.
 *
 * Detects JSON pages via a two-layer approach (background service worker +
 * local content sniffing), then replaces the raw page with a formatted,
 * interactive JSON viewer.
 *
 * Depends on: formatter.js, renderer.js, search.js, clipboard.js, theme.js
 * (all loaded before this script via manifest content_scripts order)
 */

(() => {
  'use strict';

  /** JSON MIME types to detect via document.contentType */
  const JSON_CONTENT_TYPES = [
    'application/json',
    'application/ld+json',
    'application/hal+json',
    'text/json',
  ];

  /** Track whether we've already activated to prevent double-init */
  let activated = false;

  /**
   * Check if the document's Content-Type indicates JSON.
   *
   * @returns {boolean}
   */
  function isJsonContentType() {
    const ct = (document.contentType || '').toLowerCase();
    if (JSON_CONTENT_TYPES.includes(ct)) return true;
    // Match vendor JSON types like application/vnd.api+json
    if (/^application\/vnd\.[a-z0-9.+-]*\+json$/i.test(ct)) return true;
    return false;
  }

  /**
   * Check if the page body looks like raw JSON (single <pre> with parseable content).
   *
   * @returns {boolean}
   */
  function looksLikeJsonPage() {
    const pre = document.body.querySelector('pre');
    if (!pre) return false;

    // Chrome and Firefox typically render JSON in a single <pre> tag
    const childElements = document.body.children;
    const hasOnlyPre = childElements.length === 1 && childElements[0].tagName === 'PRE';

    if (!hasOnlyPre) return false;

    try {
      JSON.parse(pre.textContent);
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Extract the raw JSON string from the page.
   *
   * @returns {string}
   */
  function extractRawJson() {
    const pre = document.body.querySelector('pre');
    if (pre) return pre.textContent;
    return document.body.textContent;
  }

  /**
   * Format a byte count into a human-readable file size.
   *
   * @param {number} bytes - Size in bytes
   * @returns {string}
   */
  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /**
   * Count total items in a parsed JSON value (objects, arrays, primitives).
   *
   * @param {*} value - Parsed JSON value
   * @returns {number}
   */
  function countItems(value) {
    if (value === null || typeof value !== 'object') return 1;
    if (Array.isArray(value)) {
      return 1 + value.reduce((sum, item) => sum + countItems(item), 0);
    }
    return 1 + Object.values(value).reduce((sum, v) => sum + countItems(v), 0);
  }

  /**
   * Create an element with optional class name, text, and attributes.
   *
   * @param {string} tag - HTML tag name
   * @param {object} [opts] - Options: className, text, attrs, id
   * @returns {HTMLElement}
   */
  function createElement(tag, opts = {}) {
    const el = document.createElement(tag);
    if (opts.className) el.className = opts.className;
    if (opts.id) el.id = opts.id;
    if (opts.text) el.textContent = opts.text;
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        el.setAttribute(k, v);
      }
    }
    return el;
  }

  /**
   * Build the complete page structure for the formatted JSON viewer.
   *
   * @returns {{ rootEl: HTMLElement, contentEl: HTMLElement, rawEl: HTMLElement, toolbarEl: HTMLElement }}
   */
  function buildPageStructure() {
    const rootEl = createElement('div', { id: 'jf-root', attrs: { 'data-theme': 'light' } });

    // --- Toolbar ---
    const toolbar = createElement('div', { id: 'jf-toolbar' });

    const toolbarLeft = createElement('div', { id: 'jf-toolbar-left' });
    const toolbarRight = createElement('div', { id: 'jf-toolbar-right' });

    // Left side buttons
    const rawBtn = createElement('button', { id: 'jf-toggle-raw', className: 'jf-btn', text: 'Raw', attrs: { title: 'Toggle raw JSON' } });
    const copyBtn = createElement('button', { id: 'jf-copy', className: 'jf-btn', text: 'Copy', attrs: { title: 'Copy to clipboard' } });
    const expandBtn = createElement('button', { id: 'jf-expand-all', className: 'jf-btn', text: 'Expand All', attrs: { title: 'Expand all' } });
    const collapseBtn = createElement('button', { id: 'jf-collapse-all', className: 'jf-btn', text: 'Collapse All', attrs: { title: 'Collapse all' } });

    // Meta info span
    const metaSpan = createElement('span', { id: 'jf-meta', className: 'jf-meta' });

    toolbarLeft.appendChild(rawBtn);
    toolbarLeft.appendChild(copyBtn);
    toolbarLeft.appendChild(expandBtn);
    toolbarLeft.appendChild(collapseBtn);
    toolbarLeft.appendChild(metaSpan);

    // Right side: search + theme
    const searchBox = createElement('div', { id: 'jf-search-box' });
    const searchInput = createElement('input', {
      id: 'jf-search-input',
      attrs: { type: 'text', placeholder: 'Search\u2026' },
    });
    const searchCount = createElement('span', { id: 'jf-search-count' });
    const searchPrev = createElement('button', {
      id: 'jf-search-prev',
      className: 'jf-btn jf-btn-sm',
      text: '\u25B2',
      attrs: { title: 'Previous match' },
    });
    const searchNext = createElement('button', {
      id: 'jf-search-next',
      className: 'jf-btn jf-btn-sm',
      text: '\u25BC',
      attrs: { title: 'Next match' },
    });

    searchBox.appendChild(searchInput);
    searchBox.appendChild(searchCount);
    searchBox.appendChild(searchPrev);
    searchBox.appendChild(searchNext);

    const themeBtn = createElement('button', {
      id: 'jf-theme-toggle',
      className: 'jf-btn',
      text: '\uD83C\uDF19', // moon emoji
      attrs: { title: 'Toggle theme' },
    });

    toolbarRight.appendChild(searchBox);
    toolbarRight.appendChild(themeBtn);

    toolbar.appendChild(toolbarLeft);
    toolbar.appendChild(toolbarRight);

    // --- Content area ---
    const contentEl = createElement('div', { id: 'jf-content' });

    // --- Raw view ---
    const rawEl = document.createElement('pre');
    rawEl.id = 'jf-raw';
    rawEl.hidden = true;

    // --- Path tooltip ---
    const tooltip = createElement('div', { id: 'jf-path-tooltip' });
    tooltip.hidden = true;

    // Assemble
    rootEl.appendChild(toolbar);
    rootEl.appendChild(contentEl);
    rootEl.appendChild(rawEl);
    rootEl.appendChild(tooltip);

    return { rootEl, contentEl, rawEl, toolbarEl: toolbar };
  }

  /**
   * Display a parse error banner in the root element.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   * @param {Error} error - The parse error
   * @param {string} rawJson - The raw JSON string (shown as-is)
   */
  function showError(rootEl, error, rawJson) {
    const banner = createElement('div', {
      className: 'jf-error',
      text: `JSON Parse Error: ${error.message}`,
    });

    // Insert error banner before content
    const contentEl = rootEl.querySelector('#jf-content');
    if (contentEl) {
      rootEl.insertBefore(banner, contentEl);
    } else {
      rootEl.appendChild(banner);
    }

    // Show raw content so it's still accessible
    const rawEl = rootEl.querySelector('#jf-raw');
    if (rawEl) {
      rawEl.textContent = rawJson;
      rawEl.hidden = false;
    }

    // Hide the empty content area
    if (contentEl) {
      contentEl.hidden = true;
    }
  }

  /**
   * Wire up search input, navigation buttons, and keyboard shortcuts.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   * @param {object} root - The root NodeDescriptor
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {HTMLElement} contentEl - The #jf-content element
   */
  function wireSearch(rootEl, root, nodeMap, contentEl) {
    const searchInput = rootEl.querySelector('#jf-search-input');
    const searchCount = rootEl.querySelector('#jf-search-count');
    const searchPrev = rootEl.querySelector('#jf-search-prev');
    const searchNext = rootEl.querySelector('#jf-search-next');

    if (!searchInput) return;

    const searcher = window.JsonSearch.create(root, nodeMap, contentEl);

    /** Update the count display based on current search state. */
    function updateCount() {
      if (!searchCount) return;

      const total = searcher.getMatchCount();
      const query = searchInput.value.trim();

      if (!query) {
        searchCount.textContent = '';
      } else if (total === 0) {
        searchCount.textContent = 'No results';
      } else {
        searchCount.textContent = `${searcher.getCurrentIndex() + 1}/${total}`;
      }
    }

    // --- Debounced search on input ---
    let debounceTimer = null;

    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        searcher.search(searchInput.value.trim());
        updateCount();
      }, 300);
    });

    // --- Navigation buttons ---
    if (searchPrev) {
      searchPrev.addEventListener('click', () => {
        searcher.prev();
        updateCount();
      });
    }

    if (searchNext) {
      searchNext.addEventListener('click', () => {
        searcher.next();
        updateCount();
      });
    }

    // --- Keyboard shortcuts on search input ---
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        searcher.prev();
        updateCount();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        searcher.next();
        updateCount();
      } else if (e.key === 'Escape') {
        searcher.clear();
        searchInput.value = '';
        updateCount();
        searchInput.blur();
      }
    });

    // --- Ctrl/Cmd+F to focus search input ---
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });
  }

  /**
   * Wire up all toolbar button behaviors.
   *
   * @param {HTMLElement} rootEl - The #jf-root element
   * @param {string} rawJson - The raw JSON string
   * @param {*} parsed - The parsed JSON value
   * @param {number} [parseTimeMs] - Total parse + render time in milliseconds
   */
  function wireToolbar(rootEl, rawJson, parsed, parseTimeMs) {
    const contentEl = rootEl.querySelector('#jf-content');
    const rawEl = rootEl.querySelector('#jf-raw');
    let rawPopulated = false;
    let showingRaw = false;

    // --- Raw toggle ---
    const rawBtn = rootEl.querySelector('#jf-toggle-raw');
    if (rawBtn) {
      rawBtn.addEventListener('click', () => {
        showingRaw = !showingRaw;

        if (showingRaw) {
          // Lazy-populate the raw view on first use
          if (!rawPopulated) {
            rawEl.textContent = JSON.stringify(parsed, null, 2);
            rawPopulated = true;
          }
          contentEl.hidden = true;
          rawEl.hidden = false;
          rawBtn.classList.add('jf-btn-active');
        } else {
          contentEl.hidden = false;
          rawEl.hidden = true;
          rawBtn.classList.remove('jf-btn-active');
        }
      });
    }

    // --- Copy ---
    const copyBtn = rootEl.querySelector('#jf-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const formatted = JSON.stringify(parsed, null, 2);

        navigator.clipboard.writeText(formatted).then(() => {
          const original = copyBtn.textContent;
          copyBtn.textContent = 'Copied!';
          copyBtn.classList.add('jf-btn-active');
          setTimeout(() => {
            copyBtn.textContent = original;
            copyBtn.classList.remove('jf-btn-active');
          }, 1500);
        }).catch(() => {
          // Fallback: show brief error
          const original = copyBtn.textContent;
          copyBtn.textContent = 'Failed';
          setTimeout(() => { copyBtn.textContent = original; }, 1500);
        });
      });
    }

    // --- Expand All ---
    const expandBtn = rootEl.querySelector('#jf-expand-all');
    if (expandBtn) {
      expandBtn.addEventListener('click', () => {
        const containers = contentEl.querySelectorAll('.jf-container.jf-collapsed');
        containers.forEach((container) => {
          container.classList.remove('jf-collapsed');

          const toggle = container.querySelector('.jf-toggle');
          if (toggle) toggle.setAttribute('aria-expanded', 'true');

          const ellipsis = container.querySelector('.jf-ellipsis');
          if (ellipsis) ellipsis.hidden = true;

          // Show children and closing bracket
          const childrenDiv = container.nextElementSibling;
          if (childrenDiv && childrenDiv.classList.contains('jf-children')) {
            childrenDiv.hidden = false;
          }
          const closingLine = childrenDiv ? childrenDiv.nextElementSibling : null;
          if (closingLine && closingLine.classList.contains('jf-closing')) {
            closingLine.hidden = false;
          }
        });
      });
    }

    // --- Collapse All ---
    const collapseBtn = rootEl.querySelector('#jf-collapse-all');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const containers = contentEl.querySelectorAll('.jf-container:not(.jf-collapsed)');
        containers.forEach((container) => {
          container.classList.add('jf-collapsed');

          const toggle = container.querySelector('.jf-toggle');
          if (toggle) toggle.setAttribute('aria-expanded', 'false');

          const ellipsis = container.querySelector('.jf-ellipsis');
          if (ellipsis) ellipsis.hidden = false;

          // Hide children and closing bracket
          const childrenDiv = container.nextElementSibling;
          if (childrenDiv && childrenDiv.classList.contains('jf-children')) {
            childrenDiv.hidden = true;
          }
          const closingLine = childrenDiv ? childrenDiv.nextElementSibling : null;
          if (closingLine && closingLine.classList.contains('jf-closing')) {
            closingLine.hidden = true;
          }
        });
      });
    }

    // --- Theme toggle ---
    const themeBtn = rootEl.querySelector('#jf-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        window.JsonTheme.toggle(rootEl);
      });
    }

    // --- Meta info ---
    const metaSpan = rootEl.querySelector('#jf-meta');
    if (metaSpan) {
      const size = formatSize(new Blob([rawJson]).size);
      const items = countItems(parsed);
      let metaText = `${size} \u2022 ${items} item${items !== 1 ? 's' : ''}`;

      if (parseTimeMs !== undefined) {
        const timeDisplay = parseTimeMs < 1
          ? '<1ms'
          : `${Math.round(parseTimeMs)}ms`;
        metaText += ` \u2022 ${timeDisplay}`;
      }

      metaSpan.textContent = metaText;
    }
  }

  /**
   * Set up JSON path tooltip behavior on the content area.
   *
   * Shows the JSON path on hover over any line, positions the tooltip
   * next to the line, and copies the path to clipboard on click.
   *
   * @param {HTMLElement} contentEl - The #jf-content element
   * @param {HTMLElement} tooltip - The #jf-path-tooltip element
   * @param {Map} nodeMap - The path -> NodeDescriptor map (reserved for future use)
   */
  function setupPathTooltip(contentEl, tooltip, nodeMap) {
    if (!contentEl || !tooltip) return;

    /** Currently hovered line element, used to avoid redundant updates. */
    let activeLine = null;

    // --- Mouse enter (capture phase for delegation) ---
    contentEl.addEventListener('mouseenter', (e) => {
      const line = e.target.closest('.jf-line[data-path]');
      if (!line || line === activeLine) return;

      activeLine = line;
      const path = line.dataset.path;

      tooltip.textContent = path;
      tooltip.hidden = false;

      // Position tooltip next to the line
      const rect = line.getBoundingClientRect();
      tooltip.style.top = rect.top + window.scrollY + 'px';
      tooltip.style.left = (rect.right + 8) + 'px';
      tooltip.style.right = '';

      // If tooltip overflows the viewport right edge, anchor to the right
      const tooltipRect = tooltip.getBoundingClientRect();
      if (tooltipRect.right > window.innerWidth) {
        tooltip.style.left = '';
        tooltip.style.right = '8px';
      }
    }, true);

    // --- Mouse leave (capture phase for delegation) ---
    contentEl.addEventListener('mouseleave', (e) => {
      const line = e.target.closest('.jf-line');
      if (!line) return;

      activeLine = null;
      tooltip.hidden = true;
    }, true);

    // --- Click on tooltip to copy path ---
    tooltip.addEventListener('click', () => {
      const pathText = tooltip.textContent;
      if (!pathText || pathText === 'Copied!') return;

      window.JsonClipboard.copyText(pathText).then(() => {
        const originalText = pathText;
        tooltip.textContent = 'Copied!';
        tooltip.classList.add('jf-tooltip-copied');

        setTimeout(() => {
          tooltip.textContent = originalText;
          tooltip.classList.remove('jf-tooltip-copied');
        }, 1000);
      }).catch(() => {
        // Silently fail — tooltip is a convenience feature
      });
    });
  }

  /**
   * Main activation: replace the page with the formatted JSON viewer.
   *
   * @param {string} rawJson - The raw JSON string
   */
  function activate(rawJson) {
    if (activated) return;
    activated = true;

    // Strip UTF-8 BOM if present
    if (rawJson.charCodeAt(0) === 0xFEFF) {
      rawJson = rawJson.slice(1);
    }

    // Build the page structure
    const { rootEl, contentEl, rawEl } = buildPageStructure();

    // Add ARIA tree role to content area
    contentEl.setAttribute('role', 'tree');

    // Clear the original page and attach our root
    document.body.textContent = '';
    document.body.appendChild(rootEl);

    // Reset body styles to prevent interference
    document.body.style.margin = '0';
    document.body.style.padding = '0';

    // Try to parse and render, measuring performance
    let parsed;
    let root;
    let nodeMap;
    let totalTimeMs;

    const t0 = performance.now();

    try {
      const result = window.JsonFormatter.buildTree(rawJson);
      root = result.root;
      nodeMap = result.nodeMap;
      parsed = result.parsed;
    } catch (error) {
      showError(rootEl, error, rawJson);
      // Initialize theme even on error
      window.JsonTheme.init(rootEl);
      return;
    }

    // Render the tree
    window.JsonRenderer.renderTree(root, contentEl, nodeMap, { rawSize: rawJson.length });

    totalTimeMs = performance.now() - t0;

    // Wire up toolbar (pass timing info)
    wireToolbar(rootEl, rawJson, parsed, totalTimeMs);

    // Wire up search
    wireSearch(rootEl, root, nodeMap, contentEl);

    // Wire up path tooltip
    const tooltip = rootEl.querySelector('#jf-path-tooltip');
    setupPathTooltip(contentEl, tooltip, nodeMap);

    // Initialize theme
    window.JsonTheme.init(rootEl);
  }

  /**
   * Listen for background script notifications that this page is JSON.
   */
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'json-detected' && !activated) {
      const rawJson = extractRawJson();
      try {
        JSON.parse(rawJson);
        activate(rawJson);
      } catch (e) {
        // Content-Type said JSON but content isn't parseable — skip
      }
    }
  });

  /**
   * Two-layer detection on page load.
   */
  function detect() {
    // Layer 1: Check document.contentType locally
    if (isJsonContentType()) {
      const rawJson = extractRawJson();
      activate(rawJson);
      return;
    }

    // Layer 2: Check if it looks like a JSON page (single <pre> with valid JSON)
    if (looksLikeJsonPage()) {
      const rawJson = extractRawJson();
      activate(rawJson);
      return;
    }

    // Layer 3: Poll the background script (it may have detected JSON via headers)
    // Only trust the signal if the content is actually parseable JSON
    try {
      chrome.runtime.sendMessage({ type: 'is-json?' }, (response) => {
        if (chrome.runtime.lastError) return; // Extension context invalidated
        if (response && response.isJson && !activated) {
          const rawJson = extractRawJson();
          try {
            JSON.parse(rawJson);
            activate(rawJson);
          } catch (e) {
            // Background thought it was JSON but content isn't parseable — skip
          }
        }
      });
    } catch (e) {
      // Extension context not available
    }
  }

  // Test-only: expose internal helpers
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    window.JsonFmtContent = { _internals: { formatSize, countItems, isJsonContentType, looksLikeJsonPage, extractRawJson } };
  }

  // Run detection
  detect();
})();
