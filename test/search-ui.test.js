/**
 * search-ui.test.js — Tier 2 (DOM-coupled) tests for JsonSearch.
 *
 * Validates search highlighting, match cycling, clearing, and
 * auto-expansion of collapsed ancestors.
 */

describe('JsonSearch (UI)', () => {
  let JsonFormatter;
  let JsonRenderer;
  let JsonSearch;

  beforeAll(() => {
    JsonFormatter = loadModule('formatter.js');
    JsonRenderer = loadModule('renderer.js');
    JsonSearch = loadModule('search.js');
  });

  const TEST_JSON =
    '{"name":"John","address":{"city":"NYC","zip":"10001"},"tags":["dev","js"]}';

  let container;
  let root;
  let nodeMap;
  let searcher;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);

    const tree = JsonFormatter.buildTree(TEST_JSON);
    root = tree.root;
    nodeMap = tree.nodeMap;

    JsonRenderer.renderTree(root, container, nodeMap);
    searcher = JsonSearch.create(root, nodeMap, container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // ---------------------------------------------------------------------------
  //  Search highlights matches
  // ---------------------------------------------------------------------------

  it('highlights matching values with .jf-search-match', () => {
    searcher.search('John');
    expect(searcher.getMatchCount()).toBe(1);

    const matchEl = container.querySelector('.jf-search-match');
    expect(matchEl).not.toBeNull();
    expect(matchEl.textContent).toContain('John');
  });

  // ---------------------------------------------------------------------------
  //  Active match styling
  // ---------------------------------------------------------------------------

  it('marks the first match as .jf-search-active', () => {
    searcher.search('John');
    const active = container.querySelector('.jf-search-active');
    expect(active).not.toBeNull();
    expect(active.textContent).toContain('John');
  });

  // ---------------------------------------------------------------------------
  //  next() cycles through matches
  // ---------------------------------------------------------------------------

  it('next() advances the current index and wraps around', () => {
    // "10001" only matches the value of $.address.zip
    // Search for something with multiple matches: "js" matches key in tags? No.
    // "dev" matches value. Let's search "N" which matches key "name" and value "John" and city "NYC"
    // Actually let's use a targeted approach: search for a term with known multiple matches
    searcher.search('js');
    // "js" matches: value "js" in tags
    // Let's try a broader search
    searcher.clear();

    // Search for something with multiple matches
    // Keys: name, address, city, zip, tags
    // Values: John, NYC, 10001, dev, js
    // "a" appears in: key "name", key "address", key "tags"
    searcher.search('a');
    const count = searcher.getMatchCount();
    expect(count).toBeGreaterThanOrEqual(2);

    expect(searcher.getCurrentIndex()).toBe(0);

    searcher.next();
    expect(searcher.getCurrentIndex()).toBe(1);

    // Advance to end and wrap
    for (let i = 2; i < count; i++) {
      searcher.next();
    }
    expect(searcher.getCurrentIndex()).toBe(count - 1);

    searcher.next();
    expect(searcher.getCurrentIndex()).toBe(0); // wrapped
  });

  // ---------------------------------------------------------------------------
  //  prev() cycles backwards
  // ---------------------------------------------------------------------------

  it('prev() wraps to last match from the first', () => {
    searcher.search('a');
    const count = searcher.getMatchCount();
    expect(count).toBeGreaterThanOrEqual(2);

    expect(searcher.getCurrentIndex()).toBe(0);

    searcher.prev();
    expect(searcher.getCurrentIndex()).toBe(count - 1); // wrapped to last
  });

  // ---------------------------------------------------------------------------
  //  clear() removes highlights
  // ---------------------------------------------------------------------------

  it('clear() removes all highlight classes and resets count', () => {
    searcher.search('John');
    expect(searcher.getMatchCount()).toBeGreaterThan(0);

    searcher.clear();

    expect(container.querySelectorAll('.jf-search-match').length).toBe(0);
    expect(container.querySelectorAll('.jf-search-active').length).toBe(0);
    expect(searcher.getMatchCount()).toBe(0);
  });

  // ---------------------------------------------------------------------------
  //  ensureVisible expands collapsed ancestors
  // ---------------------------------------------------------------------------

  it('expands collapsed ancestors when searching for a nested value', () => {
    // Manually collapse the "address" container
    const addressLine = container.querySelector(
      '.jf-container[data-path="$.address"]'
    );
    expect(addressLine).not.toBeNull();

    // Click to collapse
    addressLine.click();
    expect(addressLine.classList.contains('jf-collapsed')).toBe(true);

    // Now search for "NYC" which is inside the collapsed address
    searcher.search('NYC');
    expect(searcher.getMatchCount()).toBe(1);

    // The address container should have been expanded
    expect(addressLine.classList.contains('jf-collapsed')).toBe(false);
  });

  // ---------------------------------------------------------------------------
  //  No results
  // ---------------------------------------------------------------------------

  it('returns zero matches and no highlights for non-matching query', () => {
    searcher.search('xyz');
    expect(searcher.getMatchCount()).toBe(0);
    expect(container.querySelectorAll('.jf-search-match').length).toBe(0);
    expect(container.querySelectorAll('.jf-search-active').length).toBe(0);
  });
});
