/** Where wires start and end. On a node with a pin for each wire, `pin` is the id of the wire that has this one. */
export default function Port({ id, side, pin, label, carries = false }) {
  const title = pin ? label : !label ? 'Wire in a task' : side === 'in' ? `What ${label} depends on` : `What depends on ${label}`;
  return <span className={`port port-${side}${carries ? ' has-payload' : ''}`} data-port={`${id}|${side}${pin ? `|${pin}` : ''}`} title={title} />;
}
