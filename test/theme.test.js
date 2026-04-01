/**
 * Tier 3 — Chrome API integration tests for theme.js
 *
 * Tests theme initialisation from chrome.storage, OS preference fallback,
 * light/dark toggling with persistence, and cross-context theme-change messages.
 */

// ---------------------------------------------------------------------------
//  matchMedia mock (must be defined BEFORE loadModule captures the query)
// ---------------------------------------------------------------------------

let prefersDark = false;
const matchMediaListeners = [];

/**
 * Install a matchMedia mock whose `.matches` reads `prefersDark` lazily via
 * a getter, so tests can change the value after the IIFE has captured
 * the darkModeQuery reference.
 */
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn((query) => ({
    get matches() { return prefersDark; },
    media: query,
    addEventListener: vi.fn((event, fn) => { matchMediaListeners.push(fn); }),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// ---------------------------------------------------------------------------
//  Load the module once — the IIFE captures matchMedia at evaluation time.
//  Because the mock uses a getter for `matches`, tests can influence its
//  return value by setting `prefersDark` before calling init/toggle.
// ---------------------------------------------------------------------------

beforeAll(() => {
  loadModule('theme.js');
});

// ---------------------------------------------------------------------------
//  Per-test DOM and mock setup
// ---------------------------------------------------------------------------

let rootEl;

beforeEach(() => {
  resetChromeMock();

  // Reset matchMedia helpers
  prefersDark = false;
  matchMediaListeners.length = 0;

  // Build minimal DOM required by theme.js
  rootEl = document.createElement('div');
  rootEl.dataset.theme = 'light';

  const btn = document.createElement('button');
  btn.id = 'jf-theme-toggle';
  rootEl.appendChild(btn);

  document.body.appendChild(rootEl);
});

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
//  Tests
// ---------------------------------------------------------------------------

describe('JsonTheme — Chrome API integration', () => {
  it('init — applies stored theme from chrome.storage', () => {
    chrome.storage.local.set({ 'jf-theme': 'dark' });

    window.JsonTheme.init(rootEl);

    expect(rootEl.dataset.theme).toBe('dark');
  });

  it('init — falls back to OS light preference', () => {
    prefersDark = false;
    // No stored theme — should fall back to OS preference (light)

    window.JsonTheme.init(rootEl);

    expect(rootEl.dataset.theme).toBe('light');
  });

  it('init — falls back to OS dark preference', () => {
    prefersDark = true;
    // No stored theme — should fall back to OS preference (dark)

    window.JsonTheme.init(rootEl);

    expect(rootEl.dataset.theme).toBe('dark');
  });

  it('toggle — switches light to dark', () => {
    rootEl.dataset.theme = 'light';

    window.JsonTheme.toggle(rootEl);

    expect(rootEl.dataset.theme).toBe('dark');
  });

  it('toggle — switches dark to light', () => {
    rootEl.dataset.theme = 'dark';

    window.JsonTheme.toggle(rootEl);

    expect(rootEl.dataset.theme).toBe('light');
  });

  it('toggle — persists to chrome.storage', () => {
    rootEl.dataset.theme = 'light';

    window.JsonTheme.toggle(rootEl);

    // Verify the preference was written to the in-memory store
    chrome.storage.local.get('jf-theme', (result) => {
      expect(result['jf-theme']).toBe('dark');
    });
  });

  it('toggle — updates button emoji', () => {
    rootEl.dataset.theme = 'light';
    const btn = rootEl.querySelector('#jf-theme-toggle');

    window.JsonTheme.toggle(rootEl);

    // After toggling to dark, the button shows sun — "click to switch to light"
    expect(btn.textContent).toBe('☀️');
  });

  it('theme-change message from popup applies new theme', () => {
    // Intercept addListener so we can capture the handler theme.js registers
    const capturedListeners = [];
    chrome.runtime.onMessage.addListener = (fn) => {
      capturedListeners.push(fn);
    };

    // Re-load so theme.js registers its listener on the current mock
    loadModule('theme.js');
    window.JsonTheme.init(rootEl);

    expect(capturedListeners.length).toBeGreaterThan(0);

    // Simulate a theme-change message from the popup
    capturedListeners[0]({ type: 'theme-change', theme: 'dark' });

    expect(rootEl.dataset.theme).toBe('dark');
  });
});
