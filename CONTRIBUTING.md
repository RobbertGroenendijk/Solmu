# Contributing

## Set up

You need Node.js 22 or newer.

```bash
npm install
npm run dev     # http://localhost:5173, rebuilds when you save. Reload the page to see it.
npm test        # the tests
npm run build   # production build into docs/
```

`npm run dev` writes to `docs/` as well. Run `npm run build` before you commit, so the published version is the production build.

## Before you commit

1. `npm test` passes. Add a test in `test/` for a new rule or a fixed bug.
2. Try the change in the browser, on a wide window and at the width of a phone.
3. If you changed what is saved, open a board that was saved before your change. See [Changing the data format](guide/development.md#changing-the-data-format).
4. Update the [user guide](guide/user-guide.md) if people will notice the change, and the README if it is something new. Show a new feature in one of the examples.
5. Something that a team shares has to work with every database. See [Sharing](guide/sharing.md#in-new-code).
6. `npm run build`, and commit `docs/` together with the source.

## Conventions

- What more than one app uses goes in `src/components/` and `src/lib/`. The rest goes in the folder of the app in `src/apps/`.
- Rules go in `src/lib/`, as functions without React. Components show things and pass on what someone did.
- Graphs are never changed in place. Every edit returns a new graph.
- Text in the app is short, in sentence case, and says what happens.

## Publishing

GitHub Pages serves the `docs/` folder of the `main` branch, so pushing to `main` publishes. It takes a minute or two.

To host a copy: in the repo, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/docs`.

`docs/` holds only the built app. Documentation is in `guide/`.
