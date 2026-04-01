/**
 * renderer.js — DOM rendering module for json-fmt.
 *
 * Builds DOM elements from the NodeDescriptor tree produced by formatter.js.
 * Handles collapse/expand via event delegation.
 *
 * Supports three rendering strategies based on file size:
 *   - Full render:    < 100KB or < 2500 nodes (current behavior)
 *   - Chunked render: 100KB–1MB or 2500–25000 nodes (progressive via requestIdleCallback)
 *   - Lazy expansion: > 1MB or > 25000 nodes (depth-limited with on-demand rendering)
 *
 * Exposes window.JsonRenderer with:
 *   renderTree(rootNode, container, nodeMap, options)
 */

(() => {
  'use strict';

  /** Regex to detect absolute URLs within string values */
  const URL_REGEX = /https?:\/\/[^\s"'<>]+/g;

  /** Regex to detect relative URL paths (e.g. /api/v1/users) */
  const RELATIVE_URL_REGEX = /(?:^|(?<=\s))\/[a-zA-Z0-9_\-][a-zA-Z0-9_\-./?&=#%@+:,;~]*/g;

  /** Strategy thresholds */
  const CHUNKED_SIZE_MIN = 100 * 1024;       // 100KB
  const CHUNKED_SIZE_MAX = 1024 * 1024;      // 1MB
  const CHUNKED_NODES_MIN = 2500;
  const CHUNKED_NODES_MAX = 25000;
  const CHUNK_BATCH_SIZE = 100;

  /** Lazy rendering: max depth rendered initially */
  const LAZY_INITIAL_DEPTH = 2;

  /**
   * Create a DOM element with optional class name and text content.
   *
   * @param {string} tag - HTML tag name
   * @param {string} [className] - CSS class to apply
   * @param {string} [textContent] - Text content
   * @returns {HTMLElement}
   */
  function el(tag, className, textContent) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (textContent !== undefined) element.textContent = textContent;
    return element;
  }

  /**
   * Create an indent span for a given depth level.
   *
   * @param {number} depth - Nesting depth
   * @returns {HTMLSpanElement}
   */
  function createIndent(depth) {
    const span = el('span', 'jf-indent');
    span.style.setProperty('--depth', depth);
    return span;
  }

  /**
   * Create a collapse/expand toggle button.
   *
   * @returns {HTMLSpanElement}
   */
  function createToggle() {
    const span = el('span', 'jf-toggle');
    span.setAttribute('tabindex', '0');
    span.setAttribute('role', 'button');
    span.setAttribute('aria-expanded', 'true');
    return span;
  }

  /**
   * Create a key span with quoted key name.
   *
   * @param {string} key - The property name
   * @returns {HTMLSpanElement}
   */
  function createKey(key) {
    return el('span', 'jf-key', `"${key}"`);
  }

  /**
   * Create a colon separator span.
   *
   * @returns {HTMLSpanElement}
   */
  function createColon() {
    return el('span', 'jf-colon', ': ');
  }

  /**
   * Create a comma span.
   *
   * @returns {HTMLSpanElement}
   */
  function createComma() {
    return el('span', 'jf-comma', ',');
  }

  /**
   * Render a string value, detecting and hyperlinking URLs.
   *
   * @param {string} value - The string value
   * @returns {HTMLSpanElement}
   */
  function createStringValue(value) {
    const span = el('span', 'jf-value jf-string');

    // Collect all URL matches (absolute and relative)
    const urlMatches = [];
    let match;

    URL_REGEX.lastIndex = 0;
    while ((match = URL_REGEX.exec(value)) !== null) {
      urlMatches.push({ start: match.index, end: match.index + match[0].length, url: match[0] });
    }

    RELATIVE_URL_REGEX.lastIndex = 0;
    while ((match = RELATIVE_URL_REGEX.exec(value)) !== null) {
      const matchedText = match[0].trimStart();
      const matchStart = match.index + (match[0].length - matchedText.length);
      // Skip if this range overlaps with an absolute URL match
      const overlaps = urlMatches.some(
        (u) => matchStart < u.end && (matchStart + matchedText.length) > u.start
      );
      if (!overlaps) {
        try {
          const resolved = new URL(matchedText, window.location.origin).href;
          urlMatches.push({ start: matchStart, end: matchStart + matchedText.length, url: resolved, display: matchedText });
        } catch (e) {
          // Invalid URL — skip
        }
      }
    }

    if (urlMatches.length === 0) {
      // No URLs — simple quoted string
      span.textContent = `"${value}"`;
      return span;
    }

    // Sort matches by position
    urlMatches.sort((a, b) => a.start - b.start);

    // Build the span with interleaved text and URL links
    span.appendChild(document.createTextNode('"'));

    let lastIndex = 0;
    for (const urlMatch of urlMatches) {
      // Text before this URL
      if (urlMatch.start > lastIndex) {
        span.appendChild(document.createTextNode(value.slice(lastIndex, urlMatch.start)));
      }

      // The URL as a clickable link
      const link = document.createElement('a');
      link.className = 'jf-url';
      link.href = urlMatch.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = urlMatch.display || urlMatch.url;
      span.appendChild(link);

      lastIndex = urlMatch.end;
    }

    // Remaining text after the last URL
    if (lastIndex < value.length) {
      span.appendChild(document.createTextNode(value.slice(lastIndex)));
    }

    span.appendChild(document.createTextNode('"'));
    return span;
  }

  /**
   * Create a value span for a primitive node.
   *
   * @param {object} node - A NodeDescriptor with a primitive type
   * @returns {HTMLSpanElement}
   */
  function createPrimitiveValue(node) {
    if (node.type === 'string') {
      return createStringValue(node.value);
    }

    const typeClass = `jf-value jf-${node.type}`;
    let displayValue;

    switch (node.type) {
      case 'number':
        displayValue = String(node.value);
        break;
      case 'boolean':
        displayValue = node.value ? 'true' : 'false';
        break;
      case 'null':
        displayValue = 'null';
        break;
      default:
        displayValue = String(node.value);
    }

    return el('span', typeClass, displayValue);
  }

  /**
   * Create the ellipsis span shown when a container is collapsed.
   *
   * @param {object} node - A container NodeDescriptor
   * @returns {HTMLSpanElement}
   */
  function createEllipsis(node) {
    const openBrace = node.type === 'object' ? '{' : '[';
    const closeBrace = node.type === 'object' ? '}' : ']';
    const countLabel = node.type === 'object'
      ? ` ${node.childCount} key${node.childCount !== 1 ? 's' : ''}`
      : ` ${node.childCount} item${node.childCount !== 1 ? 's' : ''}`;

    const span = el('span', 'jf-ellipsis');
    span.appendChild(el('span', 'jf-bracket', openBrace));
    span.appendChild(el('span', 'jf-ellipsis-dots', '...'));
    span.appendChild(el('span', 'jf-bracket', closeBrace));
    span.appendChild(el('span', 'jf-ellipsis-count', countLabel));
    span.hidden = true;
    return span;
  }

  /**
   * Render a primitive (leaf) node as a single line.
   *
   * @param {object} node - A primitive NodeDescriptor
   * @param {boolean} isLast - Whether this is the last sibling
   * @returns {HTMLDivElement}
   */
  function renderPrimitiveLine(node, isLast) {
    const line = el('div', 'jf-line');
    line.setAttribute('role', 'treeitem');
    line.dataset.depth = node.depth;
    line.dataset.path = node.path;

    line.appendChild(createIndent(node.depth));

    // Key (for object properties)
    if (node.key !== null) {
      line.appendChild(createKey(node.key));
      line.appendChild(createColon());
    }

    line.appendChild(createPrimitiveValue(node));

    if (!isLast) {
      line.appendChild(createComma());
    }

    return line;
  }

  /**
   * Render a container (object/array) node with its children.
   *
   * When options.lazy is false (default), renders the full subtree eagerly.
   * When options.lazy is true, nodes at depth >= options.lazyDepthThreshold
   * are rendered collapsed with empty children and a data-lazy attribute
   * for on-demand population.
   *
   * @param {object} node - A container NodeDescriptor
   * @param {boolean} isLast - Whether this is the last sibling
   * @param {object} [options] - Rendering options
   * @param {boolean} [options.lazy=false] - Whether lazy rendering is active
   * @param {number} [options.lazyDepthThreshold=2] - Depth at which nodes become lazy (only used if lazy=true)
   * @returns {HTMLElement|DocumentFragment}
   */
  function renderContainerNode(node, isLast, options) {
    const opts = options || {};
    const lazy = opts.lazy || false;
    const lazyDepthThreshold = opts.lazyDepthThreshold || 2;

    // Empty containers render inline on a single line: [] or {}
    if (node.children.length === 0) {
      const line = el('div', 'jf-line');
      line.setAttribute('role', 'treeitem');
      line.dataset.depth = node.depth;
      line.dataset.path = node.path;

      line.appendChild(createIndent(node.depth));

      if (node.key !== null) {
        line.appendChild(createKey(node.key));
        line.appendChild(createColon());
      }

      const brackets = node.type === 'object' ? '{}' : '[]';
      line.appendChild(el('span', 'jf-bracket', brackets));

      if (!isLast) {
        line.appendChild(createComma());
      }

      return line;
    }

    const fragment = document.createDocumentFragment();

    const openBracket = node.type === 'object' ? '{' : '[';
    const closeBracket = node.type === 'object' ? '}' : ']';

    // Determine if this node should be lazy (collapsed with empty children)
    const shouldBeLazy = lazy && node.depth >= lazyDepthThreshold && node.children.length > 0;

    // Opening line
    const openLine = el('div', 'jf-line jf-container');
    openLine.setAttribute('role', 'treeitem');
    openLine.dataset.depth = node.depth;
    openLine.dataset.path = node.path;

    if (shouldBeLazy) {
      openLine.classList.add('jf-collapsed');
      openLine.dataset.lazy = 'true';
    }

    openLine.appendChild(createIndent(node.depth));

    const toggle = createToggle();
    if (shouldBeLazy) {
      toggle.setAttribute('aria-expanded', 'false');
    }
    openLine.appendChild(toggle);

    if (node.key !== null) {
      openLine.appendChild(createKey(node.key));
      openLine.appendChild(createColon());
    }

    openLine.appendChild(el('span', 'jf-bracket', openBracket));

    const ellipsis = createEllipsis(node);
    if (!shouldBeLazy) {
      ellipsis.hidden = true;
    }
    openLine.appendChild(ellipsis);

    fragment.appendChild(openLine);

    // Children container
    const childrenDiv = el('div', 'jf-children');
    childrenDiv.setAttribute('role', 'group');

    if (shouldBeLazy) {
      // Leave children empty — will be populated on expand
      childrenDiv.hidden = true;
    } else {
      const childFragment = document.createDocumentFragment();

      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        const childIsLast = i === node.children.length - 1;

        if (child.type === 'object' || child.type === 'array') {
          childFragment.appendChild(renderContainerNode(child, childIsLast, opts));
        } else {
          childFragment.appendChild(renderPrimitiveLine(child, childIsLast));
        }
      }

      childrenDiv.appendChild(childFragment);
    }

    fragment.appendChild(childrenDiv);

    // Closing line
    const closeLine = el('div', 'jf-line jf-closing');
    closeLine.dataset.depth = node.depth;

    closeLine.appendChild(createIndent(node.depth));
    closeLine.appendChild(el('span', 'jf-bracket', closeBracket));

    if (!isLast) {
      closeLine.appendChild(createComma());
    }

    if (shouldBeLazy) {
      closeLine.hidden = true;
    }

    fragment.appendChild(closeLine);

    return fragment;
  }

  /**
   * Populate the children of a lazy container node on demand.
   *
   * @param {HTMLElement} containerLine - The .jf-container element with data-lazy
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {number} lazyDepthThreshold - Depth threshold for further lazy nodes
   */
  function populateLazyNode(containerLine, nodeMap, lazyDepthThreshold) {
    const path = containerLine.dataset.path;
    const node = nodeMap.get(path);
    if (!node || !node.children) return;

    const childrenDiv = containerLine.nextElementSibling;
    if (!childrenDiv || !childrenDiv.classList.contains('jf-children')) return;

    // Build the children DOM
    const lazyOpts = { lazy: true, lazyDepthThreshold: lazyDepthThreshold };
    const childFragment = document.createDocumentFragment();

    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      const childIsLast = i === node.children.length - 1;

      if (child.type === 'object' || child.type === 'array') {
        childFragment.appendChild(renderContainerNode(child, childIsLast, lazyOpts));
      } else {
        childFragment.appendChild(renderPrimitiveLine(child, childIsLast));
      }
    }

    childrenDiv.appendChild(childFragment);

    // Remove lazy marker
    delete containerLine.dataset.lazy;
  }

  // ---------------------------------------------------------------------------
  //  Chunked rendering helpers
  // ---------------------------------------------------------------------------

  /**
   * Flatten a node tree into an ordered array of render operations.
   * Each operation is { type: 'primitive'|'containerOpen'|'containerClose', node, isLast }.
   *
   * @param {object} node - A NodeDescriptor
   * @param {boolean} isLast - Whether this is the last sibling
   * @param {Array} queue - The queue to push operations into
   */
  function flattenRenderOps(node, isLast, queue) {
    if (node.type === 'object' || node.type === 'array') {
      queue.push({ type: 'containerOpen', node, isLast });

      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        const childIsLast = i === node.children.length - 1;
        flattenRenderOps(child, childIsLast, queue);
      }

      queue.push({ type: 'containerClose', node, isLast });
    } else {
      queue.push({ type: 'primitive', node, isLast });
    }
  }

  /**
   * Create a loading indicator element.
   *
   * @param {string} [text] - Initial text
   * @returns {HTMLDivElement}
   */
  function createLoadingIndicator(text) {
    return el('div', 'jf-loading', text || 'Rendering...');
  }

  /**
   * Schedule work via requestIdleCallback or setTimeout fallback.
   *
   * @param {Function} callback - Work to perform
   */
  function scheduleIdle(callback) {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(callback);
    } else {
      setTimeout(callback, 0);
    }
  }

  /**
   * Process a flattened render queue in batches, appending DOM progressively.
   *
   * Maintains a stack of open containers. When a containerOpen op is encountered,
   * we create the opening line and children div and push onto the stack. Primitives
   * append to the current stack top. containerClose pops and appends the closing line.
   *
   * @param {Array} queue - Flattened render operations
   * @param {HTMLElement} container - The DOM container to render into
   * @param {HTMLElement} loadingEl - The loading indicator element
   * @param {Function} onComplete - Called when all batches are done
   */
  function processChunkedQueue(queue, container, loadingEl, onComplete) {
    const total = queue.length;
    let index = 0;

    // Stack of { childrenDiv, node, isLast } — root container's children go
    // directly into `container`.
    const stack = [{ childrenDiv: container }];

    function processBatch() {
      const batchEnd = Math.min(index + CHUNK_BATCH_SIZE, total);

      while (index < batchEnd) {
        const op = queue[index];
        index++;

        const currentParent = stack[stack.length - 1].childrenDiv;

        if (op.type === 'primitive') {
          currentParent.appendChild(renderPrimitiveLine(op.node, op.isLast));

        } else if (op.type === 'containerOpen') {
          const node = op.node;
          const openBracket = node.type === 'object' ? '{' : '[';

          // Opening line
          const openLine = el('div', 'jf-line jf-container');
          openLine.setAttribute('role', 'treeitem');
          openLine.dataset.depth = node.depth;
          openLine.dataset.path = node.path;

          openLine.appendChild(createIndent(node.depth));
          openLine.appendChild(createToggle());

          if (node.key !== null) {
            openLine.appendChild(createKey(node.key));
            openLine.appendChild(createColon());
          }

          openLine.appendChild(el('span', 'jf-bracket', openBracket));
          openLine.appendChild(createEllipsis(node));

          currentParent.appendChild(openLine);

          // Children div
          const childrenDiv = el('div', 'jf-children');
          childrenDiv.setAttribute('role', 'group');
          currentParent.appendChild(childrenDiv);

          stack.push({ childrenDiv, node, isLast: op.isLast });

        } else if (op.type === 'containerClose') {
          const entry = stack.pop();
          const node = entry.node;
          const closeBracket = node.type === 'object' ? '}' : ']';

          const closeLine = el('div', 'jf-line jf-closing');
          closeLine.dataset.depth = node.depth;

          closeLine.appendChild(createIndent(node.depth));
          closeLine.appendChild(el('span', 'jf-bracket', closeBracket));

          if (!entry.isLast) {
            closeLine.appendChild(createComma());
          }

          const parentTarget = stack[stack.length - 1].childrenDiv;
          parentTarget.appendChild(closeLine);
        }
      }

      // Update loading indicator
      const pct = Math.round((index / total) * 100);
      if (loadingEl && loadingEl.parentNode) {
        loadingEl.textContent = `Rendering... ${pct}%`;
      }

      if (index < total) {
        scheduleIdle(processBatch);
      } else {
        // Done — remove loading indicator
        if (loadingEl && loadingEl.parentNode) {
          loadingEl.parentNode.removeChild(loadingEl);
        }
        if (onComplete) onComplete();
      }
    }

    scheduleIdle(processBatch);
  }

  // ---------------------------------------------------------------------------
  //  Strategy detection
  // ---------------------------------------------------------------------------

  /**
   * Determine the rendering strategy for a given file.
   *
   * @param {number} rawSize - Raw JSON string length in characters
   * @param {number} nodeCount - Total node count (root.size)
   * @returns {'full'|'chunked'|'lazy'}
   */
  function detectStrategy(rawSize, nodeCount) {
    if (rawSize > CHUNKED_SIZE_MAX || nodeCount > CHUNKED_NODES_MAX) {
      return 'lazy';
    }
    if (rawSize >= CHUNKED_SIZE_MIN || nodeCount >= CHUNKED_NODES_MIN) {
      return 'chunked';
    }
    return 'full';
  }

  // ---------------------------------------------------------------------------
  //  renderTree — main entry point
  // ---------------------------------------------------------------------------

  /**
   * Render the full tree into a container element.
   *
   * @param {object} rootNode - The root NodeDescriptor
   * @param {HTMLElement} container - The DOM element to render into
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {object} [options] - Rendering options
   * @param {number} [options.rawSize] - Raw JSON string length for strategy detection
   */
  function renderTree(rootNode, container, nodeMap, options) {
    const opts = options || {};
    const rawSize = opts.rawSize || 0;
    const nodeCount = rootNode.size || 0;
    const strategy = detectStrategy(rawSize, nodeCount);

    // Clear existing content
    container.textContent = '';

    if (strategy === 'full') {
      // --- Full render (original behavior) ---
      const fragment = document.createDocumentFragment();

      if (rootNode.type === 'object' || rootNode.type === 'array') {
        fragment.appendChild(renderContainerNode(rootNode, true));
      } else {
        // Root is a primitive value (unusual but valid JSON)
        fragment.appendChild(renderPrimitiveLine(rootNode, true));
      }

      container.appendChild(fragment);
      setupToggleHandlers(container, nodeMap, 'full');

    } else if (strategy === 'chunked') {
      // --- Chunked render (medium files) ---
      const loadingEl = createLoadingIndicator('Rendering... 0%');
      container.appendChild(loadingEl);

      // Flatten the tree into a render queue
      const queue = [];
      flattenRenderOps(rootNode, true, queue);

      // Process in batches via requestIdleCallback
      processChunkedQueue(queue, container, loadingEl, () => {
        setupToggleHandlers(container, nodeMap, 'chunked');
      });

    } else {
      // --- Lazy render (large files) ---
      const lazyDepthThreshold = LAZY_INITIAL_DEPTH;
      const lazyOpts = { lazy: true, lazyDepthThreshold: lazyDepthThreshold };

      const fragment = document.createDocumentFragment();

      if (rootNode.type === 'object' || rootNode.type === 'array') {
        fragment.appendChild(renderContainerNode(rootNode, true, lazyOpts));
      } else {
        fragment.appendChild(renderPrimitiveLine(rootNode, true));
      }

      container.appendChild(fragment);
      setupToggleHandlers(container, nodeMap, 'lazy', lazyDepthThreshold);
    }
  }

  // ---------------------------------------------------------------------------
  //  Toggle handlers
  // ---------------------------------------------------------------------------

  /**
   * Set up event delegation for collapse/expand toggle buttons.
   *
   * @param {HTMLElement} container - The content container element
   * @param {Map} nodeMap - The path -> NodeDescriptor map
   * @param {string} strategy - The rendering strategy ('full'|'chunked'|'lazy')
   * @param {number} [lazyDepthThreshold] - Depth threshold for lazy rendering
   */
  function setupToggleHandlers(container, nodeMap, strategy, lazyDepthThreshold) {
    container.addEventListener('click', (e) => {
      // Allow clicking anywhere on a container line to toggle, not just the arrow
      const containerLine = e.target.closest('.jf-container');
      if (!containerLine) return;

      // Don't toggle when clicking links inside values
      if (e.target.closest('a')) return;

      const toggle = containerLine.querySelector('.jf-toggle');
      if (!toggle) return;

      // Check for lazy node — populate children before expanding
      if (strategy === 'lazy' && containerLine.dataset.lazy === 'true') {
        populateLazyNode(containerLine, nodeMap, lazyDepthThreshold);
      }

      toggleContainer(containerLine, toggle);
    });

    // Also support Enter/Space on keyboard
    container.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;

      const toggle = e.target.closest('.jf-toggle');
      if (!toggle) return;

      e.preventDefault();
      const containerLine = toggle.closest('.jf-container');
      if (!containerLine) return;

      // Check for lazy node — populate children before expanding
      if (strategy === 'lazy' && containerLine.dataset.lazy === 'true') {
        populateLazyNode(containerLine, nodeMap, lazyDepthThreshold);
      }

      toggleContainer(containerLine, toggle);
    });
  }

  /**
   * Toggle a container between collapsed and expanded states.
   *
   * @param {HTMLElement} containerLine - The .jf-container line element
   * @param {HTMLElement} toggle - The .jf-toggle element
   */
  function toggleContainer(containerLine, toggle) {
    const isCollapsed = containerLine.classList.toggle('jf-collapsed');

    // The children div and closing bracket line are the next two siblings
    const childrenDiv = containerLine.nextElementSibling;
    const closingLine = childrenDiv ? childrenDiv.nextElementSibling : null;

    // Toggle visibility of children and closing bracket
    if (childrenDiv && childrenDiv.classList.contains('jf-children')) {
      childrenDiv.hidden = isCollapsed;
    }
    if (closingLine && closingLine.classList.contains('jf-closing')) {
      closingLine.hidden = isCollapsed;
    }

    // Toggle the ellipsis
    const ellipsis = containerLine.querySelector('.jf-ellipsis');
    if (ellipsis) {
      ellipsis.hidden = !isCollapsed;
    }

    // Update ARIA
    toggle.setAttribute('aria-expanded', !isCollapsed);
  }

  // Expose on window for content script access
  window.JsonRenderer = {
    renderTree,
  };

  // Test-only: expose internal helpers
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    window.JsonRenderer._internals = { detectStrategy, flattenRenderOps };
  }
})();
