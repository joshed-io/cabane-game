import { Confirm, Copy, Field } from './ui/controls';
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { call, operation, me, signOut, explain, type User } from './account/api';
import { SignIn, Picture } from './account/Start';
import { loadSettings } from './settings';
import type { Snapshot } from './world/schema';

const Walk = lazy(() => import('./Walk'));
const params = new URLSearchParams(location.search);
const sample = ['demo', 'library', 'stress'].find((k) => params.has(k));
const id = params.get('world') || params.get('settings') || params.get('tokens');
const base = '/api/worlds';
type Row = { id: string; name: string };
type Key = Row & { last_use: number | null };

function Tokens({ world }: { world: Row }) {
  const path = base + '/' + world.id + '/tokens';
  const [keys, set] = useState<Key[]>();
  const [issued, show] = useState<{ id: string; token: string }>();
  const [error, fail] = useState('');
  useEffect(() => {
    const hide = () => show(undefined);
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);
  // Keep a keyboard user's place when the form and the new token swap.
  const secret = useRef<HTMLElement>(null);
  const shown = useRef(false);
  useEffect(() => {
    if (issued) secret.current?.focus();
    else if (shown.current) document.querySelector<HTMLInputElement>('.name-form input')?.focus();
    shown.current = !!issued;
  }, [issued?.id]);
  const url = location.origin + '/mcp';
  async function refresh() {
    fail('');
    set((await call<{ tokens: Key[] }>('GET', path)).tokens);
  }
  useEffect(() => {
    refresh().catch((e) => fail(explain(e)));
  }, []);
  return (
    <>
      <p className="muted">
        Each token can read and change everything in <a href={'?settings=' + world.id}>{world.name}</a>. Use one per connection.
      </p>
      {issued ? (
        <section className="secret" role="status" tabIndex={-1} ref={secret}>
          <strong>Copy this token now. You won’t see it again.</strong>
          <Copy label="token" value={issued.token}>
            <button className="quiet" onClick={() => show(undefined)}>
              Hide token
            </button>
          </Copy>
        </section>
      ) : (
        <NameForm
          label="Issue token"
          run={async (name) => {
            show(await call('POST', path, { name }));
            await refresh().catch((e) => fail(explain(e)));
          }}
        />
      )}
      <section className="entries">
        <h2>Active tokens</h2>
        {!error &&
          (!keys ? (
            <p role="status">Loading tokens…</p>
          ) : (
            !keys.length && <p className="muted">No tokens yet. Issue one above to connect an agent.</p>
          ))}
        {keys?.map((k) => (
          <div className="spread" key={k.id}>
            <div>
              <b>{k.name}</b>
              <p className="muted">{k.last_use ? 'Last used ' + new Date(k.last_use).toLocaleString() : 'Never used'}</p>
            </div>
            <Confirm
              action="Revoke"
              onConfirm={async () => {
                try {
                  await call('DELETE', path + '/' + k.id, {});
                  if (issued?.id === k.id) show(undefined);
                  await refresh();
                } catch (e) {
                  fail(explain(e));
                }
              }}
            >
              Revoke {k.name} immediately? Its connection will lose access.
            </Confirm>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
      </section>
      <section>
        <h2>Connect a client</h2>
        <Copy label="MCP address" value={url} />
        <Copy
          label="connection snippet"
          value={JSON.stringify(
            { mcpServers: { cabanon: { type: 'http', url, headers: { Authorization: 'Bearer <token>' } } } },
            null,
            2,
          )}
        />
        <p>Replace &lt;token&gt; in your client's private configuration.</p>
      </section>
    </>
  );
}
function NameForm({ label, run, primary = true }: { primary?: boolean; label: string; run: (s: string) => Promise<void> }) {
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  return (
    <form
      className="name-form"
      noValidate
      onChange={() => fail('')}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const name = String(new FormData(form).get('name')).trim();
        if (!name) return fail('Enter a name.');
        wait(true);
        fail('');
        try {
          await run(name);
          form.reset();
        } catch (e) {
          fail(explain(e));
        } finally {
          wait(false);
        }
      }}
    >
      <Field
        label={label === 'Issue token' ? 'Token name' : 'New world name'}
        name="name"
        required
        maxLength={label === 'Issue token' ? 60 : 160}
        hint={
          label === 'Issue token' ? 'Use letters, numbers, underscores or hyphens. The name “player” is reserved.' : undefined
        }
        error={error}
      />
      <button className={primary ? 'primary' : ''} disabled={busy}>
        {busy ? 'Working…' : label}
      </button>
    </form>
  );
}
function Doorbell({ world }: { world: Row }) {
  const path = base + '/' + world.id + '/doorbell';
  const [saved, setSaved] = useState<{ url: string; secret?: string }>();
  const [url, setUrl] = useState('');
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(method: 'GET' | 'PUT' | 'DELETE') {
    setBusy(true);
    fail('');
    try {
      const result = await call<{ url: string; secret?: string }>(
        method,
        path,
        method === 'GET' ? undefined : method === 'PUT' ? { url } : {},
      );
      setSaved(result);
      setUrl(result.url);
    } catch (e) {
      fail(explain(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void change('GET');
    const hide = () => setSaved((current) => current && { url: current.url });
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);
  return (
    <>
      <h2>Doorbell</h2>
      <p className="muted">
        Send the world ID and latest event number to your receiver when you edit this world, at most once every five minutes.
        Agent edits stay silent.
      </p>
      {!saved && !error && <p role="status">Checking doorbell…</p>}
      {saved && (
        <form
          className="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^https:\/\//i.test(url.trim())) return fail('Enter a public address starting with https://.');
            void change('PUT');
          }}
        >
          <Field
            label="Public HTTPS address"
            type="url"
            required
            autoComplete="off"
            maxLength={2048}
            value={url}
            error={error}
            onChange={(e) => {
              setUrl(e.target.value);
              fail('');
            }}
            disabled={busy}
          />
          {saved.url && (
            <small>
              Saving replaces the signing key immediately. Update your receiver with the new key or it will reject deliveries.
            </small>
          )}
          <div className="row">
            <button disabled={busy}>{saved.url ? 'Save and replace signing key' : 'Enable doorbell'}</button>
            {saved.url && (
              <Confirm action="Disable doorbell" disabled={busy} onConfirm={() => change('DELETE')}>
                Stop sending edits to this receiver and discard its signing key?
              </Confirm>
            )}
          </div>
        </form>
      )}
      {saved?.secret && (
        <div className="secret" role="status">
          <strong>Doorbell enabled. Save this signing key in your receiver now. It appears only once.</strong>
          <Copy label="signing key" value={saved.secret}>
            <button className="quiet" onClick={() => setSaved({ url: saved.url })}>
              Hide key
            </button>
          </Copy>
        </div>
      )}
      {!saved && error && <p role="alert">{error}</p>}
    </>
  );
}

function Settings({ world }: { world: Row }) {
  const [data, set] = useState<Snapshot>();
  const [error, fail] = useState('');
  const [nameError, invalid] = useState('');
  const [busy, wait] = useState(false);
  const [saved, report] = useState(false);
  useEffect(() => {
    operation<Snapshot>(world.id, 'get_world').then(set, (e) => fail(explain(e)));
  }, [world.id]);
  if (!data) return error ? <p role="alert">{error}</p> : <p role="status">Loading settings…</p>;
  return (
    <>
      <div className="row">
        <a href={'?tokens=' + world.id}>Manage tokens</a>
        <a href={'?world=' + world.id}>Enter world</a>
      </div>
      <form
        className="stack"
        noValidate
        onChange={() => {
          report(false);
          invalid('');
          fail('');
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          if (!String(fields.get('name')).trim()) return invalid('Enter a world name.');
          wait(true);
          report(false);
          fail('');
          try {
            await call('PATCH', base + '/' + world.id + '/settings', {
              ...Object.fromEntries(fields),
              yard: fields.has('yard'),
            });
            report(true);
          } catch (e) {
            fail(explain(e));
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset className="stack" disabled={busy}>
          <Field label="World name" required name="name" maxLength={160} defaultValue={data.name} error={nameError} />
          <Picture initial={data.settings.pixels || loadSettings().pixels} />
          <label>
            Daylight
            <select name="time" defaultValue={data.settings.time}>
              <option value="auto">Automatic</option>
              <option value="day">Day</option>
              <option value="dusk">Dusk</option>
              <option value="night">Night</option>
            </select>
          </label>
          <label className="row">
            <input type="checkbox" name="yard" defaultChecked={data.settings.yard} /> Show the yard
          </label>
          <div className="row">
            <button className="primary">{busy ? 'Saving…' : 'Save settings'}</button>
            <span role="status">{saved && 'Settings saved'}</span>
          </div>
          {error && <p role="alert">{error}</p>}
        </fieldset>
      </form>
      <section className="stack">
        <Doorbell world={world} />
      </section>
    </>
  );
}

function PageTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title + ' · Cabanon';
    return () => {
      document.title = 'Cabanon';
    };
  }, [title]);
  return null;
}

export function App() {
  const [user, set] = useState<User | null>();
  const [worlds, list] = useState<Row[]>();
  const [error, fail] = useState('');
  useEffect(() => {
    if (sample) return;
    me()
      .then(async (u) => {
        set(u);
        if (u) list((await call<{ worlds: Row[] }>('GET', base)).worlds);
      })
      .catch((e) => fail(explain(e)));
  }, []);
  const w = worlds?.find((r) => r.id === id);
  if (sample || (params.has('world') && w))
    return (
      <Suspense fallback={<main className="start">Opening Cabanon…</main>}>
        <Walk sample={sample} id={w?.id} />
      </Suspense>
    );
  const signup = params.has('signup');
  const title =
    user === null
      ? signup
        ? 'Create an account'
        : 'Sign in'
      : !worlds
        ? error
          ? 'Couldn’t open Cabanon'
          : 'Opening…'
        : !w
          ? 'Your worlds'
          : params.has('tokens')
            ? 'Access tokens'
            : 'World settings';
  return (
    <main className="start">
      <div className={user === null ? 'account auth' : 'account'}>
        <PageTitle title={title} />
        <header className="spread">
          <strong>Cabanon</strong>
          {user === null && signup && <a href="/">← Sign in</a>}
          {w ? (
            <a href="/">← Worlds</a>
          ) : (
            user && (
              <button
                className="quiet"
                onClick={() =>
                  signOut().then(
                    () => location.replace('/'),
                    (e) => fail(explain(e)),
                  )
                }
              >
                Sign out
              </button>
            )
          )}
        </header>
        <h1>{title}</h1>
        {error && <p role="alert">{error}</p>}
        {user === null ? (
          <>
            <p className="muted">A quiet place to think, write and walk around.</p>
            <SignIn signup={signup} onSignedIn={() => location.replace(id ? location.href : '/')} />
          </>
        ) : !worlds ? (
          error ? (
            <a href={location.href}>Try again</a>
          ) : (
            <p role="status">Checking your account…</p>
          )
        ) : w ? (
          params.has('tokens') ? (
            <Tokens world={w} />
          ) : (
            <Settings world={w} />
          )
        ) : (
          <>
            <p className="muted">{user?.email}</p>
            {id && <p role="alert">This world isn't available on this account.</p>}
            {!worlds.length && <p>Create your first world to start exploring.</p>}
            <div className="entries">
              {worlds.map((r) => (
                <div className="spread" key={r.id}>
                  <h2>{r.name}</h2>
                  <div className="row">
                    <a className="primary" href={'?world=' + r.id}>
                      Enter world
                    </a>
                    <a href={'?settings=' + r.id}>Settings</a>
                    <a href={'?tokens=' + r.id}>Tokens</a>
                  </div>
                </div>
              ))}
            </div>
            <NameForm
              primary={!worlds.length}
              label="Create world"
              run={async (name) => {
                const r = await call<Row>('POST', base, { name });
                location.assign('?settings=' + r.id);
              }}
            />
          </>
        )}
        {!w && (worlds || user === null) && (
          <section className="stack">
            <h2>Explore without saving</h2>
            <div className="row">
              <a href="?demo">Walk the demo</a>
              <a href="?library">Kind library</a>
            </div>
            <Picture />
          </section>
        )}
      </div>
    </main>
  );
}
