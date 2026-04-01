/**
 * search.js — Search module for json-fmt.
 *
 * Walks the data tree (not the DOM) for fast case-insensitive matching,
 * then highlights matches in the rendered DOM and provides next/prev cycling.
 *
 * Exposes window.JsonSearch with:
 *   create(rootNode, nodeMap, contentEl) -> SearchInstance
 */

(() => {
  'use strict';

  /**
   * Collect all ancestor paths for a given JSON path.
   * For example, "$.users[0].name" yields ["$", "$.users", "$.users[0]"].
   *
   * @param {string} path - A JSON path like "$.foo.bar[2].baz"
   * @returns {string[]} Ancestor paths from root to immediate parent
   */
  function getAncestorPaths(path) {
    const ancestors = [];

    // Walk the path string and collect each prefix that ends a segment
    let i = 1; // skip the leading '$'
    while (i < path.length) {
      if (path[i] === '.') {
        // Dot notation segment — capture everything before the dot
        ancestors.push(path.slice(0, i));
        i++;
      } else if (path[i] === '[') {
        // Bracket notation — capture everything before the bracket
        ancestors.push(path.slice(0, i));
        // Skip to the closing bracket
        const close = path.indexOf(']', i);
        if (close === -1) break;
        i = close + 1;
      } else {
        i++;
      }
    }

    // Always include root
    if (ancestors.length === 0 || ancestors[0] !== '$') {
      ancestors.unshift('$');
    }

    return ancestors;
  }

  /**
   * Stringify a node value for search matching.
   *
   * @param {object} node - A NodeDescriptor
   * @returns {string} The stringified value
   */
  function stringifyValue(node) {
    if (node.type === 'null') return 'null';
    if (node.type === 'object' || node.type === 'array') return '';
    return String(node.value);
  }

  /**
   * Walk the data tree recursively, collecting nodes that match the query.
   *
   * @param {object} node - A NodeDescriptor
   * @param {string} lowerQuery - The search query (already lowercased)
   * @param {Array} results - Accumulator for matches
   */
  function walkTree(node, lowerQuery, results) {
    // Check key match
    if (node.key !== null && String(node.key).toLowerCase().includes(lowerQuery)) {
      results.push({ path: node.path, matchType: 'key' });
    }

    // Check value match (only for primitives)
    if (node.type !== 'object' && node.type !== 'array') {
      const valStr = stringifyValue(node);
      if (valStr.toLowerCase().includes(lowerQuery)) {
        results.push({ path: node.path, matchType: 'value' });
      }
    }

    // Recurse into children
    for (let i = 0; i < node.children.length; i++) {
      walkTree(node.children[i], lowerQuery, results);
    }
  }

  /**
   * Expand a collapsed container in the DOM.
   *
   * @param {HTMLElement} containerLine - A .jf-container element
   */
  function expandContainer(containerLine) {
    containerLine.classList.remove('jf-collapsed');

    const toggle = containerLine.querySelector('.jf-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');

    const ellipsis = containerLine.querySelector('.jf-ellipsis');
    if (ellipsis) ellipsis.hidden = true;

    const childrenDiv = containerLine.nextElementSibling;
    if (childrenDiv && childrenDiv.classList.contains('jf-children')) {
      childrenDiv.hidden = false;
    }

    const closingLine = childrenDiv ? childrenDiv.nextElementSibling : null;
    if (closingLine && closingLine.classList.contains('jf-closing')) {
      closingLine.hidden = false;
    }
  }

  /**
   * Create a search instance bound to a specific tree and content element.
   *
   * @param {object} rootNode - The root NodeDescriptor from JsonFormatter.buildTree
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {HTMLElement} contentEl - The #jf-content DOM element
   * @returns {object} Search instance with search/next/prev/clear/getMatchCount/getCurrentIndex
   */
  function create(rootNode, nodeMap, contentEl) {
    /** @type {Array<{path: string, matchType: 'key'|'value'}>} */
    let matches = [];

    /** Current active match index (-1 means no active match) */
    let currentIndex = -1;

    /**
     * Ensure a node at the given path is visible by expanding all collapsed ancestors.
     *
     * @param {string} path - The JSON path to make visible
     */
    function ensureVisible(path) {
      const ancestors = getAncestorPaths(path);

      for (let i = 0; i < ancestors.length; i++) {
        const ancestorPath = ancestors[i];
        const line = contentEl.querySelector(
          `.jf-container[data-path="${CSS.escape(ancestorPath)}"]`
        );

        if (line && line.classList.contains('jf-collapsed')) {
          expandContainer(line);
        }
      }
    }

    /**
     * Find the DOM span for a match (either .jf-key or .jf-value).
     *
     * @param {{path: string, matchType: 'key'|'value'}} match
     * @returns {HTMLElement|null}
     */
    function getMatchElement(match) {
      const line = contentEl.querySelector(
        `.jf-line[data-path="${CSS.escape(match.path)}"]`
      );
      if (!line) return null;

      if (match.matchType === 'key') {
        return line.querySelector('.jf-key');
      }
      return line.querySelector('.jf-value');
    }

    /**
     * Add highlight class to all match elements.
     */
    function highlightAll() {
      for (let i = 0; i < matches.length; i++) {
        const el = getMatchElement(matches[i]);
        if (el) el.classList.add('jf-search-match');
      }
    }

    /**
     * Set a specific match as active, scroll it into view.
     *
     * @param {number} index - The match index to activate
     */
    function setActive(index) {
      // Remove previous active
      if (currentIndex >= 0 && currentIndex < matches.length) {
        const prevEl = getMatchElement(matches[currentIndex]);
        if (prevEl) prevEl.classList.remove('jf-search-active');
      }

      currentIndex = index;

      if (currentIndex >= 0 && currentIndex < matches.length) {
        const match = matches[currentIndex];
        ensureVisible(match.path);

        const el = getMatchElement(match);
        if (el) {
          el.classList.add('jf-search-active');
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    }

    /**
     * Search the data tree for nodes matching the query.
     *
     * @param {string} query - The search query
     */
    function search(query) {
      clear();

      if (!query || !query.trim()) return;

      const lowerQuery = query.toLowerCase();
      walkTree(rootNode, lowerQuery, matches);

      if (matches.length === 0) return;

      // Ensure all matches are visible and highlighted
      for (let i = 0; i < matches.length; i++) {
        ensureVisible(matches[i].path);
      }

      highlightAll();

      // Activate the first match
      setActive(0);
    }

    /**
     * Move to the next match (wraps around).
     */
    function next() {
      if (matches.length === 0) return;

      const nextIndex = (currentIndex + 1) % matches.length;
      setActive(nextIndex);
    }

    /**
     * Move to the previous match (wraps around).
     */
    function prev() {
      if (matches.length === 0) return;

      const prevIndex = (currentIndex - 1 + matches.length) % matches.length;
      setActive(prevIndex);
    }

    /**
     * Clear all search highlights and reset state.
     */
    function clear() {
      // Remove all highlight classes
      const highlighted = contentEl.querySelectorAll('.jf-search-match');
      for (let i = 0; i < highlighted.length; i++) {
        highlighted[i].classList.remove('jf-search-match', 'jf-search-active');
      }

      matches = [];
      currentIndex = -1;
    }

    /**
     * Get the total number of matches.
     *
     * @returns {number}
     */
    function getMatchCount() {
      return matches.length;
    }

    /**
     * Get the current active match index.
     *
     * @returns {number}
     */
    function getCurrentIndex() {
      return currentIndex;
    }

    return {
      search,
      next,
      prev,
      clear,
      getMatchCount,
      getCurrentIndex,
    };
  }

  // Expose on window for content script access
  window.JsonSearch = {
    create,
  };

  // Test-only: expose internal helpers
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    window.JsonSearch._internals = { getAncestorPaths, stringifyValue, walkTree };
  }
})();
