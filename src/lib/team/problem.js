/** An error that the app understands. `kind` is 'offline' to try again later, 'refused', or 'signed-out'. */
export const problem = (kind, text) => Object.assign(new Error(text || kind), { kind });
