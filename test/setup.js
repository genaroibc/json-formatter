/**
 * test/setup.js — Test environment setup for json-fmt.
 *
 * Provides Chrome API mocks, a module loader for IIFE scripts,
 * and polyfills needed by jsdom.
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

// ---------------------------------------------------------------------------
//  NODE_ENV
// ---------------------------------------------------------------------------

process.env.NODE_ENV = 'test';

// ---------------------------------------------------------------------------
//  CSS.escape polyfill (jsdom doesn't provide it)
// ---------------------------------------------------------------------------

if (!globalThis.CSS) {
  globalThis.CSS = { escape: (str) => str.replace(/([^\w-])/g, '\\$1') };
}

// ---------------------------------------------------------------------------
//  jsdom polyfills for missing browser APIs
// ---------------------------------------------------------------------------

// scrollIntoView is not implemented in jsdom
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

// matchMedia is not implemented in jsdom
if (!window.matchMedia) {
  window.matchMedia = function (query) {
    return {
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() {},
    };
  };
}

// execCommand is not implemented in jsdom
if (!document.execCommand) {
  document.execCommand = function () { return true; };
}

// ---------------------------------------------------------------------------
//  Chrome API mock
// ---------------------------------------------------------------------------

let storageData = {};
let messageListeners = [];
let webRequestListeners = [];

function createChromeMock() {
  return {
    storage: {
      local: {
        get(key, callback) {
          if (typeof key === 'string') {
            callback({ [key]: storageData[key] });
          } else if (Array.isArray(key)) {
            const result = {};
            key.forEach((k) => { result[k] = storageData[k]; });
            callback(result);
          } else {
            callback(storageData);
          }
        },
        set(data) {
          Object.assign(storageData, data);
        },
      },
    },
    runtime: {
      sendMessage(msg, callback) {
        if (callback) callback({});
      },
      onMessage: {
        addListener(fn) {
          messageListeners.push(fn);
        },
      },
      lastError: null,
    },
    tabs: {
      sendMessage(_tabId, _msg) {
        return Promise.resolve();
      },
      onRemoved: {
        addListener() {},
      },
    },
    webRequest: {
      onHeadersReceived: {
        addListener(fn, filter, opts) {
          webRequestListeners.push({ fn, filter, opts });
        },
      },
    },
  };
}

globalThis.chrome = createChromeMock();

/**
 * Reset all Chrome mock state (storage, listeners).
 * Call this in beforeEach() to isolate tests.
 */
globalThis.resetChromeMock = function resetChromeMock() {
  storageData = {};
  messageListeners = [];
  webRequestListeners = [];
  globalThis.chrome = createChromeMock();
};

// ---------------------------------------------------------------------------
//  Module loader helper
// ---------------------------------------------------------------------------

/**
 * Load an IIFE-based source file by evaluating it in the global scope.
 * The file typically attaches something to `window` (e.g., window.JsonFormatter).
 *
 * @param {string} filePath - Path relative to the project root (e.g., 'formatter.js')
 * @returns {*} The global that was attached (looked up by convention)
 */
globalThis.loadModule = function loadModule(filePath) {
  const absPath = resolve(process.cwd(), filePath);
  const code = readFileSync(absPath, 'utf-8');
  // Indirect eval runs in global scope
  (0, eval)(code);

  // Return a reference based on common naming conventions
  const baseName = filePath.replace(/.*\//, '').replace('.js', '');
  const mapping = {
    formatter: () => window.JsonFormatter,
    search: () => window.JsonSearch,
    renderer: () => window.JsonRenderer,
    content: () => window.JsonFmtContent,
    clipboard: () => window.JsonClipboard,
    theme: () => window.JsonTheme,
  };

  const getter = mapping[baseName];
  return getter ? getter() : undefined;
};
