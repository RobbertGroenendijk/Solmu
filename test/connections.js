// Every kind of database has a line here, to go through the same tests in connections.test.js. Each gives an empty team with
// { connect, first, stop }: connect() is the connection of a new browser, and first(connection) makes its owner the first manager.
import { accountsIn } from '../server/accounts.js';
import { makeServer } from '../server/app.js';
import { openDatabase } from '../server/database.js';
import { firebaseConnection } from '../src/lib/team/firebase.js';
import { serverConnection } from '../src/lib/team/server.js';
import { setupText } from '../src/lib/team/supabase-setup.js';
import { supabaseConnection } from '../src/lib/team/supabase.js';
import { makeFirebase } from './firebase-double.js';
import { hasPostgres, makeSupabase } from './supabase-double.js';

export const boss = { name: 'Boss', email: 'boss@x.fi', password: 'correct horse' };

export const TEAMS = {
  async server() {
    const database = openDatabase(':memory:');
    const server = makeServer({ database, log: () => {} });
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    const address = `http://127.0.0.1:${server.address().port}`;
    return {
      connect: () => serverConnection({ address }),
      first: (connection) => connection.join({ code: accountsIn(database).invite({ role: 'admin' }), ...boss }),
      stop: () => { server.closeAllConnections(); return server.stop(); },
    };
  },
  async firebase() {
    const firebase = makeFirebase();
    return {
      connect: () => { const browser = firebase.browser(); return firebaseConnection({ options: {}, load: async () => browser }); },
      async first(connection) {
        firebase.addUser(boss.email, boss.password, 'boss');
        firebase.set('people/boss', { name: boss.name, email: boss.email, role: 'admin' });
        return connection.signIn(boss);
      },
      stop: () => {},
    };
  },
  ...(hasPostgres ? {
    async supabase() {
      const supabase = await makeSupabase();
      const code = 'first-code-of-the-team-1234';
      await supabase.run(setupText(code));
      return { supabase, connect: () => supabaseConnection(supabase), first: (connection) => connection.join({ code, ...boss }), stop: supabase.stop };
    },
  } : {}),
};
