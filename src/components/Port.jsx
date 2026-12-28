/** Where wires start and end. */
export default function Port({ id, side, label }) {
  return (
    <span className={`port port-${side}`} data-port={`${id}|${side}`}
      title={side === 'in' ? `What ${label} depends on` : `What depends on ${label}`} />
  );
}
