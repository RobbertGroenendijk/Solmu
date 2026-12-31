// Approval nodes. Each lists the tasks before it that are ticked for approval (approval-tasks.js), and people approve those one
// by one. That never changes the status of a task. What comes after the node waits until all of them are approved.
//
// { kind: 'approval', approvers: [{ id, name }], need, approvals: [{ id, task, at }] }
//   need       how many people have to approve each task, or null for all of them
//   approvals  who approved which task and when: the id of the approver, and the key of the task
//
// A task that no approval node lists can be approved by itself: task.approved = { id, name, at }. Anyone who can change the task can do
// that, and nothing waits for it.
//
// With a team, the id of an approver is that of their account, and the database only takes an approval from that account.
// In one browser there are no accounts, so there it goes by the name in Settings.
import { readKey } from './keys.js';
import { me } from './me.js';
import { isTeam } from './shared.js';

const isId = (v) => typeof v === 'string' && /^[\w-]+$/.test(v);

const isTime = (at) => !Number.isNaN(Date.parse(at));
/** Who approved a task by itself, as fields to put in it. */
export const readApproved = ({ approved: a }) => (isId(a?.id) && isTime(a.at) ? { approved: { id: a.id, name: typeof a.name === 'string' ? a.name : '', at: new Date(a.at).toISOString() } } : {});
export const approveNow = (now = new Date()) => ({ approved: { ...me(), at: now.toISOString() } });

/** isTask says whether something can be the key of a task. */
export function readApproval(raw, isTask = (key) => readKey(key) === key) {
  const approvers = (Array.isArray(raw.approvers) ? raw.approvers : []).filter((p) => isId(p?.id)).map((p) => ({ id: p.id, name: typeof p.name === 'string' ? p.name : '' }))
    .filter((p, i, all) => all.findIndex((o) => o.id === p.id) === i);
  const seen = new Set();
  const approvals = (Array.isArray(raw.approvals) ? raw.approvals : []).filter((a) => {
    const name = `${a?.id} ${a?.task}`;
    return approvers.some((p) => p.id === a?.id) && isTask(a.task) && isTime(a.at) && !seen.has(name) && seen.add(name);
  }).map((a) => ({ id: a.id, task: a.task, at: new Date(a.at).toISOString() }));
  return { approvers, need: Number.isInteger(raw.need) && raw.need > 0 ? raw.need : null, ...(approvals.length ? { approvals } : {}) };
}

/** What to change on a node when you approve a task there, or take that back. */
export const toggled = (node, id, task) => (approvalOf(node, id, task) ? withoutApproval(node, id, task) : withApproval(node, id, task));

/** How many people have to approve each task. Never more than there are. */
export const neededOf = ({ approvers, need }) => (need ? Math.min(need, approvers.length) : approvers.length);
export const approvalOf = (node, id, task) => node.approvals?.find((a) => a.id === id && a.task === task);
/** Who approved a task, by its key. */
export const approvedBy = (node, task) => node.approvers.filter((p) => approvalOf(node, p.id, task));
export const isApproved = (node, task) => node.approvers.length > 0 && approvedBy(node, task).length >= neededOf(node);

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** You, among the people who can approve, or undefined. */
export const youIn = ({ approvers }, who = me(), team = isTeam()) => approvers.find((p) => p.id === who.id)
  || (team || !who.name.trim() ? undefined : approvers.find((p) => same(p.name, who.name)));

export const withApproval = (node, id, task, now = new Date()) => ({ approvals: [...(node.approvals || []).filter((a) => a.id !== id || a.task !== task), { id, task, at: now.toISOString() }] });
export const withoutApproval = (node, id, task) => onlyApprovals(node, (a) => a.id !== id || a.task !== task);
export const onlyApprovals = (node, keep) => { const approvals = (node.approvals || []).filter(keep); return { approvals: approvals.length ? approvals : undefined }; };

/** For example: Anna, Ben or Cleo. */
export const listNames = (people, word) => { const names = people.map((p) => p.name || 'Someone'); return names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`; };
export const ruleOf = (node) => {
  const count = neededOf(node);
  if (!node.approvers.length) return 'Choose who has to approve this.';
  if (count === node.approvers.length) return count === 1 ? `${node.approvers[0].name} has to approve each task.` : `${listNames(node.approvers, 'and')} ${count === 2 ? 'both' : 'all'} have to approve each task.`;
  return count === 1 ? `${listNames(node.approvers, 'or')} has to approve each task.` : `${count} of ${listNames(node.approvers, 'or')} have to approve each task.`;
};
