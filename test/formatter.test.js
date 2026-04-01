/**
 * Tier 1 tests for formatter.js — pure logic, no DOM.
 */

describe('JsonFormatter', () => {
  let JsonFormatter;
  let internals;

  beforeAll(() => {
    JsonFormatter = loadModule('formatter.js');
    internals = JsonFormatter._internals;
  });

  // -----------------------------------------------------------------------
  //  getType
  // -----------------------------------------------------------------------
  describe('getType', () => {
    it('returns "null" for null (not "object")', () => {
      expect(internals.getType(null)).toBe('null');
    });

    it('returns "array" for arrays (not "object")', () => {
      expect(internals.getType([1, 2, 3])).toBe('array');
      expect(internals.getType([])).toBe('array');
    });

    it('returns "object" for plain objects', () => {
      expect(internals.getType({})).toBe('object');
      expect(internals.getType({ a: 1 })).toBe('object');
    });

    it('returns "string" for strings', () => {
      expect(internals.getType('hello')).toBe('string');
      expect(internals.getType('')).toBe('string');
    });

    it('returns "number" for numbers', () => {
      expect(internals.getType(42)).toBe('number');
      expect(internals.getType(0)).toBe('number');
      expect(internals.getType(-3.14)).toBe('number');
    });

    it('returns "boolean" for booleans', () => {
      expect(internals.getType(true)).toBe('boolean');
      expect(internals.getType(false)).toBe('boolean');
    });
  });

  // -----------------------------------------------------------------------
  //  buildKeyPath
  // -----------------------------------------------------------------------
  describe('buildKeyPath', () => {
    it('uses dot notation for simple keys', () => {
      expect(internals.buildKeyPath('$', 'name')).toBe('$.name');
    });

    it('uses bracket notation for keys with special chars', () => {
      expect(internals.buildKeyPath('$', 'my-key')).toBe('$["my-key"]');
    });

    it('uses bracket notation for keys with dots', () => {
      expect(internals.buildKeyPath('$', 'a.b')).toBe('$["a.b"]');
    });
  });

  // -----------------------------------------------------------------------
  //  buildIndexPath
  // -----------------------------------------------------------------------
  describe('buildIndexPath', () => {
    it('formats array index with bracket notation', () => {
      expect(internals.buildIndexPath('$', 0)).toBe('$[0]');
    });

    it('works with nested paths', () => {
      expect(internals.buildIndexPath('$.items', 3)).toBe('$.items[3]');
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — primitives
  // -----------------------------------------------------------------------
  describe('buildTree — primitives', () => {
    it('handles a string root', () => {
      const { root } = JsonFormatter.buildTree('"hello"');
      expect(root.type).toBe('string');
      expect(root.value).toBe('hello');
      expect(root.path).toBe('$');
    });

    it('handles a number root', () => {
      const { root } = JsonFormatter.buildTree('42');
      expect(root.type).toBe('number');
      expect(root.value).toBe(42);
    });

    it('handles boolean true', () => {
      const { root } = JsonFormatter.buildTree('true');
      expect(root.type).toBe('boolean');
      expect(root.value).toBe(true);
    });

    it('handles boolean false', () => {
      const { root } = JsonFormatter.buildTree('false');
      expect(root.type).toBe('boolean');
      expect(root.value).toBe(false);
    });

    it('handles null', () => {
      const { root } = JsonFormatter.buildTree('null');
      expect(root.type).toBe('null');
      expect(root.value).toBe(null);
    });

    it('handles a quoted string value', () => {
      const { root } = JsonFormatter.buildTree('"hello"');
      expect(root.type).toBe('string');
      expect(root.value).toBe('hello');
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — objects
  // -----------------------------------------------------------------------
  describe('buildTree — objects', () => {
    it('handles empty object', () => {
      const { root } = JsonFormatter.buildTree('{}');
      expect(root.type).toBe('object');
      expect(root.childCount).toBe(0);
      expect(root.children).toEqual([]);
      expect(root.size).toBe(1);
    });

    it('handles simple object with one key', () => {
      const { root } = JsonFormatter.buildTree('{"a": 1}');
      expect(root.childCount).toBe(1);
      expect(root.children.length).toBe(1);
      expect(root.children[0].key).toBe('a');
      expect(root.children[0].path).toBe('$.a');
      expect(root.children[0].value).toBe(1);
    });

    it('increments depth for nested objects', () => {
      const { root } = JsonFormatter.buildTree('{"a": {"b": 1}}');
      expect(root.depth).toBe(0);
      expect(root.children[0].depth).toBe(1);
      expect(root.children[0].children[0].depth).toBe(2);
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — arrays
  // -----------------------------------------------------------------------
  describe('buildTree — arrays', () => {
    it('handles empty array', () => {
      const { root } = JsonFormatter.buildTree('[]');
      expect(root.type).toBe('array');
      expect(root.childCount).toBe(0);
      expect(root.size).toBe(1);
    });

    it('handles array of primitives with null keys and bracket paths', () => {
      const { root } = JsonFormatter.buildTree('[10, 20, 30]');
      expect(root.childCount).toBe(3);
      expect(root.children[0].key).toBe(null);
      expect(root.children[0].path).toBe('$[0]');
      expect(root.children[1].path).toBe('$[1]');
      expect(root.children[2].path).toBe('$[2]');
    });

    it('handles mixed-type arrays', () => {
      const { root } = JsonFormatter.buildTree('[1, "two", true, null]');
      expect(root.children[0].type).toBe('number');
      expect(root.children[1].type).toBe('string');
      expect(root.children[2].type).toBe('boolean');
      expect(root.children[3].type).toBe('null');
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — nodeMap
  // -----------------------------------------------------------------------
  describe('buildTree — nodeMap', () => {
    it('contains all paths in the tree', () => {
      const { nodeMap } = JsonFormatter.buildTree('{"a": 1, "b": [2, 3]}');
      expect(nodeMap.has('$')).toBe(true);
      expect(nodeMap.has('$.a')).toBe(true);
      expect(nodeMap.has('$.b')).toBe(true);
      expect(nodeMap.has('$.b[0]')).toBe(true);
      expect(nodeMap.has('$.b[1]')).toBe(true);
    });

    it('nodeMap.get("$") returns the root node', () => {
      const { root, nodeMap } = JsonFormatter.buildTree('{"x": 1}');
      expect(nodeMap.get('$')).toBe(root);
    });

    it('retrieves deep nested paths', () => {
      const { nodeMap } = JsonFormatter.buildTree('{"a": {"b": {"c": 42}}}');
      const node = nodeMap.get('$.a.b.c');
      expect(node).toBeDefined();
      expect(node.value).toBe(42);
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — size computation
  // -----------------------------------------------------------------------
  describe('buildTree — size computation', () => {
    it('leaf node has size 1', () => {
      const { root } = JsonFormatter.buildTree('42');
      expect(root.size).toBe(1);
    });

    it('object with 3 primitive keys has size 4', () => {
      const { root } = JsonFormatter.buildTree('{"a": 1, "b": 2, "c": 3}');
      expect(root.size).toBe(4);
    });

    it('computes size bottom-up for nested structures', () => {
      // {"a": {"b": 1}} => root(1) + a(1) + b(1) = 3
      const { root } = JsonFormatter.buildTree('{"a": {"b": 1}}');
      expect(root.size).toBe(3);
      expect(root.children[0].size).toBe(2); // "a" object: itself + child
      expect(root.children[0].children[0].size).toBe(1); // "b" leaf
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — originalValue
  // -----------------------------------------------------------------------
  describe('buildTree — originalValue', () => {
    it('root originalValue is the same reference as parsed', () => {
      const { root, parsed } = JsonFormatter.buildTree('{"a": 1}');
      expect(root.originalValue).toBe(parsed);
    });

    it('nested object originalValue is the sub-object reference', () => {
      const { root, parsed } = JsonFormatter.buildTree('{"nested": {"x": 10}}');
      expect(root.children[0].originalValue).toBe(parsed.nested);
    });
  });

  // -----------------------------------------------------------------------
  //  buildTree — errors
  // -----------------------------------------------------------------------
  describe('buildTree — errors', () => {
    it('throws SyntaxError on invalid JSON', () => {
      expect(() => JsonFormatter.buildTree('{invalid}')).toThrow(SyntaxError);
    });

    it('throws on empty string', () => {
      expect(() => JsonFormatter.buildTree('')).toThrow();
    });
  });
});
