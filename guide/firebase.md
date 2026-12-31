# Firebase

Firebase is a service from Google, for a team that does not want to run a server. Solmu uses its Authentication for accounts, and its Realtime Database for everything else. The app stays on GitHub Pages.

> **Not tried on a real Firebase project yet.** The code and the access rules in `firebase/rules.json` were tested with a stand-in for Firebase, which can't prove that the real one works the same. Try both with a project that has nothing important in it, and check that someone without an invitation can't read anything, before a team uses it.

## Set it up

In the [Firebase console](https://console.firebase.google.com/):

1. Make a project.
2. Under **Authentication**, turn on **Email/Password**. Add `robbertgroenendijk.github.io` to the authorized domains.
3. Make a **Realtime Database**, in locked mode. Not a Firestore database.
4. Paste [`firebase/rules.json`](../firebase/rules.json) under its **Rules**, and publish them. They decide who can see and change what, so don't use it without them.
5. Add a web app to the project. You get a list of options.
6. In Solmu, open **... > Share with a team**, choose **Firebase** and paste them. That is for your own browser, and goes along in the links you make. Or put them in `CONNECTION` in `src/config.js`, for everyone who opens the app. They are not secret: the rules protect the data.

   ```js
   export const CONNECTION = { kind: 'firebase', options: { apiKey: '...', authDomain: '...', databaseURL: '...', projectId: '...', appId: '...' } };
   ```

   `databaseURL` has to be in there. It is at the top of the database's page.

7. Make the first account yourself. Under **Authentication**, add a user and copy its user UID. In the database, add `people`, in it that UID, and in that `name`, `email`, and `role` with the text `admin`.
8. If you changed `config.js`, run `npm run build`, and push. Everyone who opens the site has to sign in from then on.

Invite others in Solmu, under **... > Team**. Roles and access to projects work as on [your own server](server.md#who-may-do-what). One thing differs: everyone in the team could find out how many projects there are, and who has access to them, but not their names or what is in them.

## Good to know

- Anyone can make an account at Firebase, but without a link from a manager it can't see or change anything.
- **Forgot your password?** sends an email from Firebase.
- Removing someone from the team takes away what they can do. Their account stays in Firebase until you delete it there.
- Every visit fetches all projects that you have access to. That counts towards what Firebase allows for free, so keep an eye on **Usage** in the console.
- Firebase's own code is loaded from Google when someone opens the app. Its version is at the top of `src/lib/team/firebase.js`.
- For a backup, use **Back up everything** in Solmu, or export the database in the console.
