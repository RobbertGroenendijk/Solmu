# Supabase

Supabase is a service on the web with a database, accounts and live changes. It is the quickest way to try working with a team, because you set it up in Solmu itself and don't have to publish the app again.

> **Not tried on a real Supabase project by its makers yet.** The setup and all rules were tested on a real PostgreSQL, the database that Supabase uses, with a stand-in for Supabase's accounts and live messages. Try it with something that is not important first, and keep a backup.

## Set it up

Open **... > Share with a team** and choose **Supabase**. The page has a button for each step.

1. Make a project at [supabase.com](https://supabase.com/dashboard/projects).
2. Press **Copy the setup**, paste it in the **SQL editor** of the project, and press **Run**. If Supabase asks whether you are sure, you can go on: it only adds things for Solmu.
3. Under **Authentication > Sign In / Providers > Email**, turn off **Confirm email**. Without an email server of your own, Supabase sends two emails an hour, and only to people in your own Supabase organization.
4. Press **Connect** at the top of the project. Copy the **Project URL** and the **publishable key** to Solmu.
5. Press **Test the connection**. It says what is missing.
6. Press **Connect and make your account**. You are the first, so you manage the team.
7. Choose which of your projects to share.

Never use a **secret** key or the **service_role** key. Solmu refuses them, because they can do everything.

## Try it on your own

1. Open **... > Team**, choose a role and press **Make a link**.
2. Open that link in a private window, or in another browser, and make a second account with another email address. It doesn't have to exist when Confirm email is off.
3. Change something in one window. It shows up in the other.

## Your team

Only your browser knows about the database, so the links you make take its address and publishable key along. Solmu asks people first whether they trust who sent it.

- **An invitation** is for one person, once, for a week.
- **Copy the address for your team** gives a link for someone who has an account already, for example on a new computer.
- **Use it for everyone who opens Solmu** gives a line for `src/config.js`. After publishing that, nobody has to choose, and links are short.

Roles and access to projects work as on [your own server](server.md#who-may-do-what).

**Disconnect** goes back to the projects in your own browser. Nothing is removed from the database.

## A forgotten password

**Forgot your password?** sends an email from Supabase. For that, add the address of the app under **Authentication > URL Configuration**, to the **Redirect URLs**, and set up your own SMTP server so that others get it too. Without one, you can choose a new password for someone in Supabase's dashboard or delete their account there and invite them again.

## Good to know

- Anyone can make an account at Supabase with the publishable key, but without a link from a manager it can't see or change anything.
- Removing someone from the team takes away what they can do. Their account stays in Supabase. When they are invited again, they use the password they had.
- A free project is paused when nobody uses it for a while. Solmu then says that Supabase has a problem. Start the project again in the dashboard.
- Without Supabase's Realtime it still works. Changes from others then take up to five seconds.
- To remove everything, run `drop schema solmu cascade;` in the SQL editor. All shared projects are gone after that.

## How it works

The setup is in `src/lib/team/supabase-setup.js`. Everything is in tables in the schema `solmu`, which the web can't reach. The app can only call the functions `solmu_...`, and those check who asks and what that person may do. Supabase may list them under its security advice, because they run with more rights than the person who calls them. That is on purpose.

Running the setup again is safe, and is how a newer version gets in. When you change it, raise `SETUP` at the top and the version in `solmu_hello`. The test in Solmu then asks to run it again.
