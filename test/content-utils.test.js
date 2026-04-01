/**
 * Tier 1 tests for content.js utility functions — formatSize, countItems, isJsonContentType.
 */

describe('JsonFmtContent utilities', () => {
  let internals;

  beforeAll(() => {
    // content.js depends on formatter, renderer, search, clipboard, and theme
    loadModule('formatter.js');
    loadModule('renderer.js');
    loadModule('search.js');
    loadModule('clipboard.js');
    loadModule('theme.js');
    const mod = loadModule('content.js');
    internals = mod._internals;
  });

  // -----------------------------------------------------------------------
  //  formatSize
  // -----------------------------------------------------------------------
  describe('formatSize', () => {
    it('formats 0 bytes', () => {
      expect(internals.formatSize(0)).toBe('0 B');
    });

    it('formats bytes under 1 KB', () => {
      expect(internals.formatSize(512)).toBe('512 B');
    });

    it('formats exactly 1 KB', () => {
      expect(internals.formatSize(1024)).toBe('1.0 KB');
    });

    it('formats 1.5 KB', () => {
      expect(internals.formatSize(1536)).toBe('1.5 KB');
    });

    it('formats exactly 1 MB', () => {
      expect(internals.formatSize(1048576)).toBe('1.0 MB');
    });

    it('formats 2.5 MB', () => {
      expect(internals.formatSize(2621440)).toBe('2.5 MB');
    });
  });

  // -----------------------------------------------------------------------
  //  countItems
  // -----------------------------------------------------------------------
  describe('countItems', () => {
    it('counts null as 1', () => {
      expect(internals.countItems(null)).toBe(1);
    });

    it('counts a string as 1', () => {
      expect(internals.countItems('hello')).toBe(1);
    });

    it('counts a number as 1', () => {
      expect(internals.countItems(42)).toBe(1);
    });

    it('counts empty object as 1', () => {
      expect(internals.countItems({})).toBe(1);
    });

    it('counts object with 2 keys as 3 (object + 2 values)', () => {
      expect(internals.countItems({ a: 1, b: 2 })).toBe(3);
    });

    it('counts nested object: {a: {b: 1}} as 3', () => {
      expect(internals.countItems({ a: { b: 1 } })).toBe(3);
    });

    it('counts empty array as 1', () => {
      expect(internals.countItems([])).toBe(1);
    });

    it('counts array with items as 1 + items count', () => {
      expect(internals.countItems([1, 2, 3])).toBe(4);
    });
  });

  // -----------------------------------------------------------------------
  //  isJsonContentType
  // -----------------------------------------------------------------------
  describe('isJsonContentType', () => {
    /** Save the original descriptor so we can restore after each test. */
    let savedDescriptor;

    beforeEach(() => {
      // jsdom defines contentType on the instance; save whichever level owns it
      savedDescriptor =
        Object.getOwnPropertyDescriptor(document, 'contentType') ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(document), 'contentType');
    });

    afterEach(() => {
      // Remove the override we placed on the instance
      delete document.contentType;
      // If there was an own-property descriptor on the instance originally, restore it
      if (savedDescriptor && Object.getOwnPropertyDescriptor(document, 'contentType') === undefined) {
        // The prototype getter is back in play — nothing else to do
      }
    });

    function setContentType(ct) {
      Object.defineProperty(document, 'contentType', {
        value: ct,
        configurable: true,
        writable: true,
      });
    }

    it('returns true for application/json', () => {
      setContentType('application/json');
      expect(internals.isJsonContentType()).toBe(true);
    });

    it('returns true for application/ld+json', () => {
      setContentType('application/ld+json');
      expect(internals.isJsonContentType()).toBe(true);
    });

    it('returns true for application/hal+json', () => {
      setContentType('application/hal+json');
      expect(internals.isJsonContentType()).toBe(true);
    });

    it('returns true for text/json', () => {
      setContentType('text/json');
      expect(internals.isJsonContentType()).toBe(true);
    });

    it('returns true for vendor JSON types like application/vnd.api+json', () => {
      setContentType('application/vnd.api+json');
      expect(internals.isJsonContentType()).toBe(true);
    });

    it('returns false for text/html', () => {
      setContentType('text/html');
      expect(internals.isJsonContentType()).toBe(false);
    });

    it('returns false for text/plain', () => {
      setContentType('text/plain');
      expect(internals.isJsonContentType()).toBe(false);
    });

    it('returns false for empty string', () => {
      setContentType('');
      expect(internals.isJsonContentType()).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  //  looksLikeJsonPage
  // -----------------------------------------------------------------------
  describe('looksLikeJsonPage', () => {
    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('returns true for a single <pre> with valid JSON', () => {
      document.body.innerHTML = '';
      const pre = document.createElement('pre');
      pre.textContent = '{"name": "test"}';
      document.body.appendChild(pre);
      expect(internals.looksLikeJsonPage()).toBe(true);
    });

    it('returns false when body has multiple children', () => {
      document.body.innerHTML = '';
      const pre = document.createElement('pre');
      pre.textContent = '{"name": "test"}';
      const div = document.createElement('div');
      div.textContent = 'extra content';
      document.body.appendChild(pre);
      document.body.appendChild(div);
      expect(internals.looksLikeJsonPage()).toBe(false);
    });

    it('returns false for a single <pre> with invalid JSON', () => {
      document.body.innerHTML = '';
      const pre = document.createElement('pre');
      pre.textContent = 'not json at all';
      document.body.appendChild(pre);
      expect(internals.looksLikeJsonPage()).toBe(false);
    });

    it('returns false for a regular HTML page (no <pre>)', () => {
      document.body.innerHTML = '<h1>Hello</h1><p>This is HTML</p>';
      expect(internals.looksLikeJsonPage()).toBe(false);
    });

    it('returns false for HTML with a <pre> among other elements (like jsonplaceholder.typicode.com)', () => {
      document.body.innerHTML = '<header>nav</header><main><pre>{"some":"json"}</pre></main><footer>foot</footer>';
      expect(internals.looksLikeJsonPage()).toBe(false);
    });

    it('returns false for empty body', () => {
      document.body.innerHTML = '';
      expect(internals.looksLikeJsonPage()).toBe(false);
    });
  });
});
