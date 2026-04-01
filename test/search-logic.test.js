/**
 * Tier 1 tests for search.js — pure logic (tree walking, ancestor paths, stringification).
 */

describe('JsonSearch', () => {
  let JsonSearch;
  let internals;
  let JsonFormatter;

  beforeAll(() => {
    JsonFormatter = loadModule('formatter.js');
    JsonSearch = loadModule('search.js');
    internals = JsonSearch._internals;
  });

  // -----------------------------------------------------------------------
  //  getAncestorPaths
  // -----------------------------------------------------------------------
  describe('getAncestorPaths', () => {
    it('returns ["$"] for root path "$"', () => {
      expect(internals.getAncestorPaths('$')).toEqual(['$']);
    });

    it('returns ["$"] for one level deep "$.name"', () => {
      expect(internals.getAncestorPaths('$.name')).toEqual(['$']);
    });

    it('returns ["$", "$.a"] for two levels deep "$.a.b"', () => {
      expect(internals.getAncestorPaths('$.a.b')).toEqual(['$', '$.a']);
    });

    it('returns ["$", "$.items"] for array index "$.items[0]"', () => {
      expect(internals.getAncestorPaths('$.items[0]')).toEqual(['$', '$.items']);
    });

    it('returns correct ancestors for deep mixed path "$.a[0].b.c"', () => {
      expect(internals.getAncestorPaths('$.a[0].b.c')).toEqual([
        '$',
        '$.a',
        '$.a[0]',
        '$.a[0].b',
      ]);
    });

    it('returns ["$"] for bracket notation key "$[\\"special-key\\"]"', () => {
      expect(internals.getAncestorPaths('$["special-key"]')).toEqual(['$']);
    });
  });

  // -----------------------------------------------------------------------
  //  stringifyValue
  // -----------------------------------------------------------------------
  describe('stringifyValue', () => {
    it('returns the string for a string node', () => {
      const node = { type: 'string', value: 'hello' };
      expect(internals.stringifyValue(node)).toBe('hello');
    });

    it('returns string of number for a number node', () => {
      const node = { type: 'number', value: 42 };
      expect(internals.stringifyValue(node)).toBe('42');
    });

    it('returns "true" for a boolean true node', () => {
      const node = { type: 'boolean', value: true };
      expect(internals.stringifyValue(node)).toBe('true');
    });

    it('returns "false" for a boolean false node', () => {
      const node = { type: 'boolean', value: false };
      expect(internals.stringifyValue(node)).toBe('false');
    });

    it('returns "null" for a null node', () => {
      const node = { type: 'null', value: null };
      expect(internals.stringifyValue(node)).toBe('null');
    });

    it('returns empty string for an object node', () => {
      const node = { type: 'object', value: null };
      expect(internals.stringifyValue(node)).toBe('');
    });

    it('returns empty string for an array node', () => {
      const node = { type: 'array', value: null };
      expect(internals.stringifyValue(node)).toBe('');
    });
  });

  // -----------------------------------------------------------------------
  //  walkTree
  // -----------------------------------------------------------------------
  describe('walkTree', () => {
    let root;

    beforeAll(() => {
      const result = JsonFormatter.buildTree(
        JSON.stringify({ name: 'John', age: 30, tags: ['a', 'b'] })
      );
      root = result.root;
    });

    it('matches by key', () => {
      const results = [];
      internals.walkTree(root, 'name', results);
      const keyMatches = results.filter((r) => r.path === '$.name' && r.matchType === 'key');
      expect(keyMatches.length).toBe(1);
    });

    it('matches by value (case insensitive)', () => {
      const results = [];
      internals.walkTree(root, 'john', results);
      const valueMatches = results.filter((r) => r.path === '$.name' && r.matchType === 'value');
      expect(valueMatches.length).toBe(1);
    });

    it('matches number values as strings', () => {
      const results = [];
      internals.walkTree(root, '30', results);
      const valueMatches = results.filter((r) => r.path === '$.age' && r.matchType === 'value');
      expect(valueMatches.length).toBe(1);
    });

    it('returns empty for non-matching query', () => {
      const results = [];
      internals.walkTree(root, 'xyz', results);
      expect(results.length).toBe(0);
    });

    it('finds multiple matches for query "a"', () => {
      const results = [];
      internals.walkTree(root, 'a', results);
      // key "name" contains 'a', key "age" contains 'a', key "tags" contains 'a', value 'a' in tags[0]
      const keyMatches = results.filter((r) => r.matchType === 'key');
      const valueMatches = results.filter((r) => r.matchType === 'value');
      expect(keyMatches.length).toBeGreaterThanOrEqual(3); // name, age, tags
      expect(valueMatches.length).toBeGreaterThanOrEqual(1); // 'a' in tags
    });

    it('does not match container types (object/array) as values', () => {
      const results = [];
      internals.walkTree(root, 'a', results);
      // The tags array itself should not produce a value match
      const tagsValueMatch = results.filter(
        (r) => r.path === '$.tags' && r.matchType === 'value'
      );
      expect(tagsValueMatch.length).toBe(0);
    });
  });
});
