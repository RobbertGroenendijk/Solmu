# Your own server

A small Node.js server lets a team share projects. It keeps everything in one SQLite file, and serves the app too. It uses only what comes with Node.js, so there is nothing to install besides that.

Until you start it, Solmu works as always: in one browser, without signing in.

## Try it on your computer

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/RobbertGroenendijk/Solmu.git
cd Solmu
npm run server
```

In a second window, make a link for your own account:

```bash
node server/manage.js invite admin
```

Open the link, choose a name and password, and pick which projects from this browser to share. Projects from the GitHub Pages site are in another place in your browser. Use **Back up everything** there, and import that file.

Invite others under **... > Team**.

## Put it online

Run it on a computer that stays on, such as a small virtual server, behind something that adds HTTPS. **Never let people sign in over plain HTTP**, because others on the network could read their password.

1. Give the server its options, for example with a systemd service:

   ```ini
   [Service]
   WorkingDirectory=/opt/solmu
   ExecStart=/usr/bin/node server/index.js
   Environment=SOLMU_DATA=/var/lib/solmu
   Environment=SOLMU_ADDRESS=https://solmu.example.com
   User=solmu
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

2. Point a proxy at it. With [Caddy](https://caddyserver.com/), which takes care of HTTPS by itself, this is the whole file:

   ```
   solmu.example.com {
     reverse_proxy 127.0.0.1:8080
   }
   ```

Give `manage.js` the same options, or it looks at another database.

| Option | Without it | What it is |
| --- | --- | --- |
| `SOLMU_PORT` | `8080` | |
| `SOLMU_HOST` | `127.0.0.1` | Who can reach it. This is only the computer itself, which is right behind a proxy |
| `SOLMU_DATA` | `server/data` | The folder with the database |
| `SOLMU_ADDRESS` | `http://localhost:8080` | Where people open the app, for the links that `manage.js` makes |
| `SOLMU_ORIGINS` | | Other addresses that serve the app, with commas in between |

### Keep the app on GitHub Pages

People can also go on using the GitHub Pages site, with only the data on your server. To try that in one browser, start the server as in step 2, and fill in its address under **... > Share with a team > Your own server**. For everyone:

1. Set `CONNECTION` in `src/config.js` to `{ kind: 'server', address: 'https://solmu.example.com' }`, run `npm run build`, and push.
2. Start the server with `SOLMU_ORIGINS=https://robbertgroenendijk.github.io`, and `SOLMU_ADDRESS=https://robbertgroenendijk.github.io/Solmu`.

Everyone who opens the site has to sign in from then on.

## Look after it

```bash
node server/manage.js people                  # who is in the team
node server/manage.js reset anna@example.com  # a link to choose a new password
node server/manage.js backup solmu-2027.db    # a copy, also while the server runs
```

Make a backup regularly, and keep it on another computer. To put one back, stop the server, remove `solmu.db`, `solmu.db-wal` and `solmu.db-shm`, and put the copy there as `solmu.db`. Ask everyone to reload the page.

The server does not send email. Links to join or to choose a new password go out however you like, work once, and last a week.

## Who may do what

| | Manager | Editor | Viewer |
| --- | --- | --- | --- |
| See projects | All | Those they have access to | Those they have access to |
| Change them | Yes | Yes | |
| Approve something they were chosen for | Yes | Yes | Yes |
| Invite people, change roles and access, remove people | Yes | | |

One server is for one team.

AI agents are not in this table: see [what an agent may do](agents.md#what-an-agent-may-do).

### Limit access to projects

A new project is open to the team. A manager can limit access in two ways:

- **For a project:** under **... > Manage projects**, click **Open to the team** and choose **Only chosen people**.
- **For a person**, such as a freelancer: under **... > Team**, click **Sees ... projects** and choose **Only chosen projects**. They don't see new projects either, unless you add them. You can also choose this before you make the link to invite them, so they never see anything else.

Someone who loses a project loses it right away, also when they have it open. Changes they had not sent yet are lost. What they exported or wrote down before stays with them.

Everyone in the team sees all departments, all **templates** and who is in the team. Don't make a template of something that only some people may know about.

## How it keeps things safe

- Passwords are kept with scrypt, and sessions and links as a hash. The database does not show any of them.
- The server only sends the projects that someone has access to, and does not tell that there are others.
- The server checks every request. Changing the app in a browser gets you nothing.
- An approval can only come from the account of someone who was chosen for that approval node. The server checks that and writes down the time. Others can only take it away, which happens when a task is opened again.
- After ten wrong passwords for an address, it takes no more for 15 minutes.
- Choosing a new password signs you out everywhere else. A session ends after 60 days without a visit.
- Other websites can't use it, except the ones in `SOLMU_ORIGINS`.
- The author of a comment or change is what the app says it is. An editor who changes the app could write in someone else's name. This does not go for approvals.
