// Who sees which project. The server uses this too, and firebase/rules.json says the same.
//
// A project is open to the team, or limited to the people who were chosen for it. A person sees every open project, or, as a
// guest, only the projects they were chosen for. Managers see everything.
//
// access = { limited, people: [id] }, or undefined for an open project that nobody was chosen for

export const maySee = (person, access) => person.role === 'admin' || Boolean(access?.people.includes(person.id)) || (!person.guest && !access?.limited);

/** What to keep for a project when these people see it. Who sees it anyway is left out. */
export const accessFor = (limited, chosen, people) => ({
  limited, people: people.filter((p) => chosen.includes(p.id) && p.role !== 'admin' && (limited || p.guest)).map((p) => p.id),
});
