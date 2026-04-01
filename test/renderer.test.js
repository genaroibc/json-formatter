/**
 * renderer.test.js — Tier 2 (DOM-coupled) tests for JsonRenderer.
 *
 * Validates strategy detection, DOM structure, syntax highlighting,
 * ARIA attributes, URL detection, collapse/expand, and edge cases.
 */

describe('JsonRenderer', () => {
  let JsonFormatter;
  let JsonRenderer;

  beforeAll(() => {
    JsonFormatter = loadModule('formatter.js');
    JsonRenderer = loadModule('renderer.js');
  });

  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // ---------------------------------------------------------------------------
  //  Helper: build + render
  // ---------------------------------------------------------------------------

  function renderJson(jsonString, options) {
    const { root, nodeMap } = JsonFormatter.buildTree(jsonString);
    JsonRenderer.renderTree(root, container, nodeMap, options);
    return { root, nodeMap };
  }

  // ---------------------------------------------------------------------------
  //  Strategy detection
  // ---------------------------------------------------------------------------

  describe('detectStrategy', () => {
    let detectStrategy;

    beforeAll(() => {
      detectStrategy = JsonRenderer._internals.detectStrategy;
    });

    it('returns "full" for small files', () => {
      expect(detectStrategy(50000, 1000)).toBe('full');
    });

    it('returns "chunked" for medium files', () => {
      expect(detectStrategy(500000, 5000)).toBe('chunked');
    });

    it('returns "lazy" for large files', () => {
      expect(detectStrategy(2000000, 50000)).toBe('lazy');
    });

    it('returns "chunked" when at exact size threshold (>= boundary)', () => {
      // rawSize === CHUNKED_SIZE_MIN triggers >= check, so it's chunked
      expect(detectStrategy(100 * 1024, 2499)).toBe('chunked');
    });

    it('returns "full" when just below both thresholds', () => {
      expect(detectStrategy(100 * 1024 - 1, 2499)).toBe('full');
    });

    it('returns "chunked" when size is small but nodes exceed threshold', () => {
      expect(detectStrategy(50000, 3000)).toBe('chunked');
    });
  });

  // ---------------------------------------------------------------------------
  //  Rendering simple objects
  // ---------------------------------------------------------------------------

  describe('rendering simple objects', () => {
    it('creates .jf-line elements for {"name": "John"}', () => {
      renderJson('{"name": "John"}');
      const lines = container.querySelectorAll('.jf-line');
      expect(lines.length).toBeGreaterThan(0);
    });

    it('wraps keys in .jf-key spans with quoted text', () => {
      renderJson('{"name": "John"}');
      const key = container.querySelector('.jf-key');
      expect(key).not.toBeNull();
      expect(key.textContent).toBe('"name"');
    });

    it('wraps string values in .jf-value.jf-string spans', () => {
      renderJson('{"name": "John"}');
      const val = container.querySelector('.jf-value.jf-string');
      expect(val).not.toBeNull();
      expect(val.textContent).toBe('"John"');
    });

    it('places colon in .jf-colon span', () => {
      renderJson('{"name": "John"}');
      const colon = container.querySelector('.jf-colon');
      expect(colon).not.toBeNull();
      expect(colon.textContent).toBe(': ');
    });
  });

  // ---------------------------------------------------------------------------
  //  Syntax highlighting classes
  // ---------------------------------------------------------------------------

  describe('syntax highlighting classes', () => {
    it('applies .jf-string to string values', () => {
      renderJson('{"a": "hello"}');
      const val = container.querySelector('.jf-value.jf-string');
      expect(val).not.toBeNull();
    });

    it('applies .jf-number to number values', () => {
      renderJson('{"a": 42}');
      const val = container.querySelector('.jf-value.jf-number');
      expect(val).not.toBeNull();
      expect(val.textContent).toBe('42');
    });

    it('applies .jf-boolean to boolean values', () => {
      renderJson('{"a": true}');
      const val = container.querySelector('.jf-value.jf-boolean');
      expect(val).not.toBeNull();
      expect(val.textContent).toBe('true');
    });

    it('applies .jf-null to null values', () => {
      renderJson('{"a": null}');
      const val = container.querySelector('.jf-value.jf-null');
      expect(val).not.toBeNull();
      expect(val.textContent).toBe('null');
    });
  });

  // ---------------------------------------------------------------------------
  //  Empty containers
  // ---------------------------------------------------------------------------

  describe('empty containers', () => {
    it('renders empty array as single line with []', () => {
      renderJson('{"items": []}');
      const lines = container.querySelectorAll('.jf-line');
      // Should NOT have a .jf-children div for the empty array
      const childrenDivs = container.querySelectorAll('.jf-children');
      // The outer object has a children div, but the empty array does not
      // The line with [] should not have a toggle
      const arrayLine = Array.from(lines).find(
        (l) => l.dataset.path === '$.items'
      );
      expect(arrayLine).toBeDefined();
      expect(arrayLine.querySelector('.jf-toggle')).toBeNull();
      expect(arrayLine.querySelector('.jf-bracket').textContent).toBe('[]');
    });

    it('renders empty object as single line with {}', () => {
      renderJson('{"data": {}}');
      const lines = container.querySelectorAll('.jf-line');
      const objLine = Array.from(lines).find(
        (l) => l.dataset.path === '$.data'
      );
      expect(objLine).toBeDefined();
      expect(objLine.querySelector('.jf-toggle')).toBeNull();
      expect(objLine.querySelector('.jf-bracket').textContent).toBe('{}');
    });
  });

  // ---------------------------------------------------------------------------
  //  Container structure
  // ---------------------------------------------------------------------------

  describe('container structure', () => {
    it('non-empty object has .jf-container line + .jf-children div + .jf-closing line', () => {
      renderJson('{"a": 1}');
      const containerLine = container.querySelector('.jf-container');
      expect(containerLine).not.toBeNull();

      const childrenDiv = containerLine.nextElementSibling;
      expect(childrenDiv).not.toBeNull();
      expect(childrenDiv.classList.contains('jf-children')).toBe(true);

      const closingLine = childrenDiv.nextElementSibling;
      expect(closingLine).not.toBeNull();
      expect(closingLine.classList.contains('jf-closing')).toBe(true);
    });

    it('.jf-container has .jf-toggle span', () => {
      renderJson('{"a": 1}');
      const containerLine = container.querySelector('.jf-container');
      const toggle = containerLine.querySelector('.jf-toggle');
      expect(toggle).not.toBeNull();
    });

    it('.jf-toggle has role="button" and aria-expanded="true"', () => {
      renderJson('{"a": 1}');
      const toggle = container.querySelector('.jf-toggle');
      expect(toggle.getAttribute('role')).toBe('button');
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
    });
  });

  // ---------------------------------------------------------------------------
  //  Ellipsis
  // ---------------------------------------------------------------------------

  describe('ellipsis', () => {
    it('container has a hidden .jf-ellipsis span', () => {
      renderJson('{"a": 1}');
      const ellipsis = container.querySelector('.jf-ellipsis');
      expect(ellipsis).not.toBeNull();
      expect(ellipsis.hidden).toBe(true);
    });

    it('ellipsis contains .jf-bracket spans and .jf-ellipsis-count', () => {
      renderJson('{"a": 1}');
      const ellipsis = container.querySelector('.jf-ellipsis');
      const brackets = ellipsis.querySelectorAll('.jf-bracket');
      expect(brackets.length).toBe(2);
      const count = ellipsis.querySelector('.jf-ellipsis-count');
      expect(count).not.toBeNull();
      expect(count.textContent).toContain('1 key');
    });
  });

  // ---------------------------------------------------------------------------
  //  URL detection
  // ---------------------------------------------------------------------------

  describe('URL detection', () => {
    it('renders absolute URLs as clickable links', () => {
      renderJson('{"url": "https://example.com/path"}');
      const link = container.querySelector('a.jf-url');
      expect(link).not.toBeNull();
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.href).toContain('https://example.com/path');
    });

    it('renders relative URLs as clickable links with resolved href', () => {
      renderJson('{"path": "/api/v1/test"}');
      const link = container.querySelector('a.jf-url');
      expect(link).not.toBeNull();
      // The href should be resolved to a full URL (based on window.location.origin)
      expect(link.href).toContain('/api/v1/test');
    });
  });

  // ---------------------------------------------------------------------------
  //  ARIA roles
  // ---------------------------------------------------------------------------

  describe('ARIA roles', () => {
    it('lines have role="treeitem"', () => {
      renderJson('{"a": 1}');
      const lines = container.querySelectorAll('.jf-line');
      for (const line of lines) {
        if (line.classList.contains('jf-closing')) continue; // closing lines don't have role
        expect(line.getAttribute('role')).toBe('treeitem');
      }
    });

    it('children divs have role="group"', () => {
      renderJson('{"a": 1}');
      const groups = container.querySelectorAll('.jf-children');
      for (const group of groups) {
        expect(group.getAttribute('role')).toBe('group');
      }
    });
  });

  // ---------------------------------------------------------------------------
  //  Commas
  // ---------------------------------------------------------------------------

  describe('commas', () => {
    it('non-last sibling has .jf-comma span', () => {
      renderJson('{"a": 1, "b": 2}');
      const lines = container.querySelectorAll('.jf-line[data-path]');
      const aLine = Array.from(lines).find((l) => l.dataset.path === '$.a');
      expect(aLine).toBeDefined();
      expect(aLine.querySelector('.jf-comma')).not.toBeNull();
    });

    it('last sibling does not have .jf-comma span', () => {
      renderJson('{"a": 1, "b": 2}');
      const lines = container.querySelectorAll('.jf-line[data-path]');
      const bLine = Array.from(lines).find((l) => l.dataset.path === '$.b');
      expect(bLine).toBeDefined();
      expect(bLine.querySelector('.jf-comma')).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  //  Collapse / expand via click
  // ---------------------------------------------------------------------------

  describe('collapse/expand via click', () => {
    it('collapses container on click: adds jf-collapsed, hides children and shows ellipsis', () => {
      renderJson('{"nested": {"a": 1}}');
      const containerLine = container.querySelector(
        '.jf-container[data-path="$.nested"]'
      );
      expect(containerLine).not.toBeNull();

      // Click to collapse
      containerLine.click();

      expect(containerLine.classList.contains('jf-collapsed')).toBe(true);

      const childrenDiv = containerLine.nextElementSibling;
      expect(childrenDiv.hidden).toBe(true);

      const ellipsis = containerLine.querySelector('.jf-ellipsis');
      expect(ellipsis.hidden).toBe(false);
    });

    it('expands container on second click: removes jf-collapsed, shows children and hides ellipsis', () => {
      renderJson('{"nested": {"a": 1}}');
      const containerLine = container.querySelector(
        '.jf-container[data-path="$.nested"]'
      );

      // Click twice: collapse then expand
      containerLine.click();
      containerLine.click();

      expect(containerLine.classList.contains('jf-collapsed')).toBe(false);

      const childrenDiv = containerLine.nextElementSibling;
      expect(childrenDiv.hidden).toBe(false);

      const ellipsis = containerLine.querySelector('.jf-ellipsis');
      expect(ellipsis.hidden).toBe(true);
    });
  });
});
