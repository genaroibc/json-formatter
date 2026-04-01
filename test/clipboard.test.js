/**
 * clipboard.test.js — Tier 2 (DOM-coupled) tests for JsonClipboard.
 *
 * Validates copy operations, fallback mechanisms, and visual feedback.
 */

describe('JsonClipboard', () => {
  let JsonClipboard;
  let JsonFormatter;

  beforeAll(() => {
    JsonFormatter = loadModule('formatter.js');
    JsonClipboard = loadModule('clipboard.js');
  });

  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(() => Promise.resolve()) },
      writable: true,
      configurable: true,
    });
  });

  // ---------------------------------------------------------------------------
  //  copyJson
  // ---------------------------------------------------------------------------

  describe('copyJson', () => {
    it('calls clipboard.writeText with pretty-printed JSON (2-space indent)', async () => {
      await JsonClipboard.copyJson({ a: 1 });
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        '{\n  "a": 1\n}'
      );
    });
  });

  // ---------------------------------------------------------------------------
  //  copySubtree
  // ---------------------------------------------------------------------------

  describe('copySubtree', () => {
    it('copies a subtree by path', async () => {
      const { nodeMap } = JsonFormatter.buildTree('{"a":{"b":1}}');
      await JsonClipboard.copySubtree(nodeMap, '$.a');
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        '{\n  "b": 1\n}'
      );
    });

    it('rejects with error for unknown path', async () => {
      const { nodeMap } = JsonFormatter.buildTree('{"a":1}');
      await expect(
        JsonClipboard.copySubtree(nodeMap, '$.unknown')
      ).rejects.toThrow('No node found for path');
    });
  });

  // ---------------------------------------------------------------------------
  //  copyText
  // ---------------------------------------------------------------------------

  describe('copyText', () => {
    it('calls navigator.clipboard.writeText with the text', async () => {
      await JsonClipboard.copyText('hello world');
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('hello world');
    });

    it('returns a promise that resolves', async () => {
      const result = JsonClipboard.copyText('test');
      expect(result).toBeInstanceOf(Promise);
      await expect(result).resolves.toBeUndefined();
    });
  });

  // ---------------------------------------------------------------------------
  //  copyText fallback
  // ---------------------------------------------------------------------------

  describe('copyText fallback', () => {
    it('uses execCommand fallback when clipboard API is unavailable', async () => {
      // Remove the clipboard API
      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const execCommandSpy = vi
        .spyOn(document, 'execCommand')
        .mockReturnValue(true);

      await JsonClipboard.copyText('hello');

      expect(execCommandSpy).toHaveBeenCalledWith('copy');
      execCommandSpy.mockRestore();
    });
  });

  // ---------------------------------------------------------------------------
  //  showFeedback
  // ---------------------------------------------------------------------------

  describe('showFeedback', () => {
    it('temporarily changes text and adds .jf-btn-active, then restores', () => {
      vi.useFakeTimers();

      const button = document.createElement('button');
      button.textContent = 'Copy';
      document.body.appendChild(button);

      JsonClipboard.showFeedback(button, 'Copied!', 100);

      // Immediately after call
      expect(button.textContent).toBe('Copied!');
      expect(button.classList.contains('jf-btn-active')).toBe(true);

      // After 100ms
      vi.advanceTimersByTime(100);

      expect(button.textContent).toBe('Copy');
      expect(button.classList.contains('jf-btn-active')).toBe(false);

      document.body.removeChild(button);
      vi.useRealTimers();
    });
  });
});
