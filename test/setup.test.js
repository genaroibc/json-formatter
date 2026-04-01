/**
 * Smoke test — verifies the test infrastructure works:
 * Chrome mock, module loader, CSS.escape polyfill, and _internals exports.
 */

describe('test infrastructure', () => {
  beforeEach(() => {
    resetChromeMock();
  });

  it('provides a chrome.storage.local mock', () => {
    chrome.storage.local.set({ foo: 'bar' });
    chrome.storage.local.get('foo', (result) => {
      expect(result.foo).toBe('bar');
    });
  });

  it('provides a chrome.runtime mock', () => {
    expect(typeof chrome.runtime.sendMessage).toBe('function');
    expect(typeof chrome.runtime.onMessage.addListener).toBe('function');
  });

  it('resets chrome mock state between tests', () => {
    chrome.storage.local.get('foo', (result) => {
      expect(result.foo).toBeUndefined();
    });
  });

  it('provides CSS.escape polyfill', () => {
    expect(CSS.escape('$.foo[0]')).toBe('\\$\\.foo\\[0\\]');
  });

  it('loads formatter.js and exposes _internals', () => {
    const mod = loadModule('formatter.js');
    expect(mod).toBeDefined();
    expect(typeof mod.buildTree).toBe('function');
    expect(mod._internals).toBeDefined();
    expect(typeof mod._internals.getType).toBe('function');
  });

  it('loads search.js and exposes _internals', () => {
    loadModule('formatter.js'); // search depends on window context
    const mod = loadModule('search.js');
    expect(mod).toBeDefined();
    expect(typeof mod.create).toBe('function');
    expect(mod._internals).toBeDefined();
    expect(typeof mod._internals.getAncestorPaths).toBe('function');
  });

  it('loads renderer.js and exposes _internals', () => {
    const mod = loadModule('renderer.js');
    expect(mod).toBeDefined();
    expect(typeof mod.renderTree).toBe('function');
    expect(mod._internals).toBeDefined();
    expect(typeof mod._internals.detectStrategy).toBe('function');
  });

  it('loads content.js and exposes _internals', () => {
    // content.js depends on formatter, renderer, search, clipboard, and theme
    loadModule('formatter.js');
    loadModule('renderer.js');
    loadModule('search.js');

    // Provide minimal stubs for clipboard and theme (content.js references them)
    window.JsonClipboard = { copyText: () => Promise.resolve() };
    window.JsonTheme = { init: () => {}, toggle: () => {} };

    const mod = loadModule('content.js');
    expect(mod).toBeDefined();
    expect(mod._internals).toBeDefined();
    expect(typeof mod._internals.formatSize).toBe('function');
    expect(typeof mod._internals.countItems).toBe('function');
    expect(typeof mod._internals.isJsonContentType).toBe('function');
  });
});
