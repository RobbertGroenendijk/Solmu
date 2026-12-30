// Approval nodes. What comes after one waits until the right people approved it.
//
// { kind: 'approval', approvers: [{ id, name }], need, approvals: [{ id, at }] }
//   need       how many of them have to approve, or null for all of them
//   approvals  who did, by the id of the approver, and when
//
// With a team, the id of an approver is that of their account, and the database only takes an approval from that account.
// In one browser there are no accounts, so there it goes by the name in Settings.
import { me } from './me.js';
import { isTeam } from './shared.js';

const isId = (v) => typeof v === 'string' && /^[\w-]+$/.test(v);

export function readApproval(raw) {
  const approvers = (Array.isArray(raw.approvers) ? raw.approvers : []).filter((p) => isId(p?.id)).map((p) => ({ id: p.id, name: typeof p.name === 'string' ? p.name : '' }))
    .filter((p, i, all) => all.findIndex((o) => o.id === p.id) === i);
  const approvals = (Array.isArray(raw.approvals) ? raw.approvals : []).filter((a, i, all) => approvers.some((p) => p.id === a?.id) && !Number.isNaN(Date.parse(a.at)) && all.findIndex((o) => o?.id === a.id) === i)
    .map((a) => ({ id: a.id, at: new Date(a.at).toISOString() }));
  return { approvers, need: Number.isInteger(raw.need) && raw.need > 0 ? raw.need : null, ...(approvals.length ? { approvals } : {}) };
}

/** How many people have to approve. Never more than there are. */
export const neededOf = ({ approvers, need }) => (need ? Math.min(need, approvers.length) : approvers.length);
export const approvalOf = (node, id) => node.approvals?.find((a) => a.id === id);
export const approvedBy = (node) => node.approvers.filter((p) => approvalOf(node, p.id));
/** Without anyone to approve it, nothing goes on. */
export const isApproved = (node) => node.approvers.length > 0 && approvedBy(node).length >= neededOf(node);

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** You, among the people who can approve, or undefined. */
export const youIn = ({ approvers }, who = me(), team = isTeam()) => approvers.find((p) => p.id === who.id)
  || (team || !who.name.trim() ? undefined : approvers.find((p) => same(p.name, who.name)));

export const withApproval = (node, id, now = new Date()) => ({ approvals: [...(node.approvals || []).filter((a) => a.id !== id), { id, at: now.toISOString() }] });
export const withoutApproval = (node, id) => { const approvals = (node.approvals || []).filter((a) => a.id !== id); return { approvals: approvals.length ? approvals : undefined }; };

/** For example: Anna, Ben or Cleo. */
export const listNames = (people, word) => { const names = people.map((p) => p.name || 'Someone'); return names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`; };
/** For example: 1 of 3 approved. */
export const countOf = (node) => (node.approvers.length ? `${approvedBy(node).length} of ${neededOf(node)} approved` : 'Nobody chosen yet');
export const ruleOf = (node) => {
  const count = neededOf(node);
  if (!node.approvers.length) return 'Choose who has to approve this.';
  if (count === node.approvers.length) return count === 1 ? `${node.approvers[0].name} has to approve this.` : `${listNames(node.approvers, 'and')} ${count === 2 ? 'both' : 'all'} have to approve this.`;
  return count === 1 ? `${listNames(node.approvers, 'or')} has to approve this.` : `${count} of ${listNames(node.approvers, 'or')} have to approve this.`;
};
