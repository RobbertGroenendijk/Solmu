// A task keeps the address of its Jira issue, always in the form https://site/browse/KEY-123.
const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

/** The issue key in a saved address, such as KEY-123. */
export const issueKey = (address) => address.slice(address.lastIndexOf('/') + 1);

/**
 * Reads what someone typed or pasted: the address of an issue, a board address with an issue open,
 * or only the key when `site` is known. Returns the address to save, or null if it is not an issue.
 */
export function readIssue(text, site = null) {
  if (!text) return null; // As most tasks in a large project.
  const input = String(text).trim();
  if (KEY.test(input.toUpperCase())) return site && `${site}/browse/${input.toUpperCase()}`;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  // Jira on a company server can live in a folder, such as /jira/browse/KEY-123.
  const direct = url.pathname.match(/^(.*)\/browse\/([^/]+)\/?$/);
  const key = (direct ? direct[2] : url.searchParams.get('selectedIssue') || '').toUpperCase();
  return KEY.test(key) ? `${url.origin}${direct ? direct[1] : ''}/browse/${key}` : null;
}

/** The Jira site that tasks here or around here already link to, so that a key alone is enough for the next task. */
export function siteOf(graph) {
  const linked = (nodes) => nodes.map((n) => n.jira || (n.inside && linked(n.inside.nodes))).find(Boolean);
  const issue = linked(graph.nodes);
  return issue ? issue.slice(0, issue.lastIndexOf('/browse/')) : graph.context?.site || null;
}
