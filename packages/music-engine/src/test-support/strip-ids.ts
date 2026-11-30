// Test support: replaces every MHD id (and id reference) by its first-seen order, so documents
// from different id sources compare equal exactly when their structure is equal.
const ID = /^[0-9A-Za-z]{12}$/;
const ID_KEYS = new Set(['id', 'from', 'to']);

export function stripIds(value: unknown): unknown {
  const seen = new Map<string, string>();
  const visit = (node: unknown, key?: string): unknown => {
    if (Array.isArray(node)) {
      return key === 'mhdIds' ? node.map((id) => visit(id, 'id')) : node.map((item) => visit(item));
    }
    if (node !== null && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, visit(v, k)]));
    }
    if (typeof node === 'string' && key !== undefined && ID_KEYS.has(key) && ID.test(node)) {
      let alias = seen.get(node);
      if (!alias) {
        alias = `#${seen.size}`;
        seen.set(node, alias);
      }
      return alias;
    }
    return node;
  };
  return visit(value);
}
