/**
 * formatter.js — Pure logic module for JSON parsing and tree building.
 *
 * Exposes window.JsonFormatter with:
 *   buildTree(jsonString) -> { root, nodeMap, parsed }
 *
 * NO DOM access — this module is purely functional.
 */

(() => {
  'use strict';

  /**
   * Characters that require a key to be quoted in path notation.
   * Keys with these chars use bracket notation instead of dot notation.
   */
  const SPECIAL_KEY_CHARS = /[^a-zA-Z0-9_$]/;

  /**
   * Format a path segment for a given key.
   * Uses dot notation for simple keys, bracket notation for special chars.
   *
   * @param {string} parentPath - The parent's JSON path
   * @param {string} key - The property name
   * @returns {string} The full path including this key
   */
  function buildKeyPath(parentPath, key) {
    if (SPECIAL_KEY_CHARS.test(key)) {
      return `${parentPath}["${key}"]`;
    }
    return `${parentPath}.${key}`;
  }

  /**
   * Format a path segment for an array index.
   *
   * @param {string} parentPath - The parent's JSON path
   * @param {number} index - The array index
   * @returns {string} The full path including this index
   */
  function buildIndexPath(parentPath, index) {
    return `${parentPath}[${index}]`;
  }

  /**
   * Determine the JSON type string for a value.
   *
   * @param {*} value - Any JSON value
   * @returns {string} One of: 'object', 'array', 'string', 'number', 'boolean', 'null'
   */
  function getType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value; // 'object', 'string', 'number', 'boolean'
  }

  /**
   * Recursively build a NodeDescriptor tree from a parsed JSON value.
   *
   * @param {*} value - The parsed JSON value
   * @param {string|null} key - The property name (null for root or array items)
   * @param {string} path - The JSON path for this node
   * @param {number} depth - The nesting depth (0 for root)
   * @param {Map} nodeMap - Accumulator map of path -> NodeDescriptor
   * @returns {object} A NodeDescriptor
   */
  function buildNode(value, key, path, depth, nodeMap) {
    const type = getType(value);

    const node = {
      type,
      key,
      value: null,        // set for primitives, null for containers
      originalValue: value,
      children: [],
      path,
      depth,
      childCount: 0,
      size: 1,            // will be updated for containers
    };

    if (type === 'object') {
      const keys = Object.keys(value);
      node.childCount = keys.length;

      for (let i = 0; i < keys.length; i++) {
        const childKey = keys[i];
        const childPath = buildKeyPath(path, childKey);
        const childNode = buildNode(value[childKey], childKey, childPath, depth + 1, nodeMap);
        node.children.push(childNode);
      }

      // Compute size bottom-up: sum of all children sizes + 1 (self)
      node.size = 1 + node.children.reduce((sum, child) => sum + child.size, 0);
    } else if (type === 'array') {
      node.childCount = value.length;

      for (let i = 0; i < value.length; i++) {
        const childPath = buildIndexPath(path, i);
        const childNode = buildNode(value[i], null, childPath, depth + 1, nodeMap);
        node.children.push(childNode);
      }

      // Compute size bottom-up
      node.size = 1 + node.children.reduce((sum, child) => sum + child.size, 0);
    } else {
      // Primitive value — store directly
      node.value = value;
    }

    // Register in the path->node map
    nodeMap.set(path, node);

    return node;
  }

  /**
   * Parse a JSON string and build a complete NodeDescriptor tree.
   *
   * @param {string} jsonString - The raw JSON string to parse
   * @returns {{ root: object, nodeMap: Map, parsed: * }}
   *   - root: The root NodeDescriptor
   *   - nodeMap: Map of JSON path -> NodeDescriptor
   *   - parsed: The raw parsed JavaScript value
   * @throws {SyntaxError} If the JSON string is invalid
   */
  function buildTree(jsonString) {
    const parsed = JSON.parse(jsonString);
    const nodeMap = new Map();
    const root = buildNode(parsed, null, '$', 0, nodeMap);

    return { root, nodeMap, parsed };
  }

  // Expose on window for content script access
  window.JsonFormatter = {
    buildTree,
  };

  // Test-only: expose internal helpers
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    window.JsonFormatter._internals = { buildKeyPath, buildIndexPath, getType, buildNode };
  }
})();
