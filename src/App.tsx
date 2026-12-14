import { lazy, Suspense, useState, useEffect } from 'react';
import { call, operation, me, signOut, explain, type User } from './account/api';
import { SignIn, PICTURES } from './account/Start';
import { loadSettings, saveSettings } from './settings';
import type { Snapshot } from './world/schema';

const Walk = lazy(() => import('./Walk'));
const params = new URLSearchParams(location.search);
const sample = ['demo', 'library', 'stress'].find((k) => params.has(k));
const id = params.get('world') || params.get('settings') || params.get('tokens');
const base = '/api/worlds';
type Row = { id: string; name: string };
type Key = Row & { last_use: number | null };

function Copy({ label, value }: { label: string; value: string }) {
  const [msg, set] = useState('');
  return (
    <div>
      <p>{label}</p>
      <pre>{value}</pre>
      <button
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => set('Copied'),
            () => set('Select and copy the text above'),
          )
        }
      >
        {msg || 'Copy ' + label}
      </button>
    </div>
  );
}

function Tokens({ world }: { world: Row }) {
  const path = base + '/' + world.id + '/tokens';
  const [keys, set] = useState<Key[]>([]);
  const [issued, show] = useState<{ id: string; token: string }>();
  const [error, fail] = useState('');
  const url = location.origin + '/mcp';
  async function refresh() {
    set((await call<{ tokens: Key[] }>('GET', path)).tokens);
  }
  useEffect(() => {
    refresh().catch((e) => fail(explain(e)));
  }, []);
  return (
    <>
      <a href={'?settings=' + world.id}>← {world.name}</a>
      <h2>Access tokens</h2>
      <p>Each token can read and change this entire world. Give each connection its own name.</p>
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
      {issued ? (
        <section>
          <strong>Save this now. It appears only once.</strong>
          <Copy label="token" value={issued.token} />
          <button onClick={() => show(undefined)}>Hide token</button>
        </section>
      ) : (
        <NameForm
          label="Issue token"
          run={async (name) => {
            show(await call('POST', path, { name }));
            await refresh();
          }}
        />
      )}
      {keys.map((k) => (
        <section key={k.id}>
          <b>{k.name}</b>
          <p>{k.last_use ? 'Last used ' + new Date(k.last_use).toLocaleString() : 'Never used'}</p>
          <button
            onClick={async () => {
              if (confirm('Revoke ' + k.name + ' immediately?'))
                try {
                  await call('DELETE', path + '/' + k.id, {});
                  if (issued?.id === k.id) show(undefined);
                  await refresh();
                } catch (e) {
                  fail(explain(e));
                }
            }}
          >
            Revoke
          </button>
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function NameForm({ label, run }: { label: string; run: (s: string) => Promise<void> }) {
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        wait(true);
        fail('');
        try {
          await run(String(new FormData(form).get('name')).trim());
          form.reset();
        } catch (e) {
          fail(explain(e));
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        Name
        <input name="name" required />
      </label>
      <button disabled={busy}>{label}</button>
      {error && <p role="alert">{error}</p>}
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
  }, []);
  return (
    <>
      <h3>Doorbell</h3>
      <p>
        Send your receiver the world ID and latest event number when you edit this world. At most once every five minutes. Agent
        edits stay silent.
      </p>
      {saved && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void change('PUT');
          }}
        >
          <label>
            Public HTTPS address
            <input
              type="url"
              required
              autoComplete="off"
              maxLength={2048}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
          </label>
          <button disabled={busy}>{saved.url ? 'Save and replace signing key' : 'Enable doorbell'}</button>
          {saved.url && (
            <button type="button" disabled={busy} onClick={() => change('DELETE')}>
              Disable doorbell
            </button>
          )}
        </form>
      )}
      {saved?.secret && (
        <>
          <p>Save this key privately in your receiver now. It appears only once.</p>
          <Copy label="signing key" value={saved.secret} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Settings({ world }: { world: Row }) {
  const [data, set] = useState<Snapshot>();
  const [error, fail] = useState('');
  useEffect(() => {
    operation<Snapshot>(world.id, 'get_world').then(set, (e) => fail(explain(e)));
  }, []);
  return (
    <>
      <a href="/">← Worlds</a>
      <h2>{world.name}</h2>
      <div className="row">
        <a href={'?tokens=' + world.id}>Manage tokens</a>
        <a href={'?world=' + world.id}>Enter world</a>
      </div>
      {data && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            try {
              await call('PATCH', base + '/' + world.id + '/settings', {
                ...Object.fromEntries(fields),
                yard: fields.has('yard'),
              });
              location.assign('/');
            } catch (e) {
              fail(explain(e));
            }
          }}
        >
          <label>
            Name
            <input required name="name" defaultValue={data.name} />
          </label>
          <label>
            Picture
            <select name="pixels" defaultValue={data.settings.pixels || loadSettings().pixels}>
              {PICTURES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Daylight
            <select name="time" defaultValue={data.settings.time}>
              {['auto', 'day', 'dusk', 'night'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" name="yard" defaultChecked={data.settings.yard} /> Show the yard
          </label>
          <button>Save settings</button>
        </form>
      )}
      <Doorbell world={world} />
      {error && <p role="alert">{error}</p>}
    </>
  );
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
  return (
    <main className="start">
      <div className="start-card">
        <h1>Cabanon</h1>
        {error && <p role="alert">{error}</p>}
        {user === null ? (
          <>
            <p className="tagline">A quiet place to think, write and walk around.</p>
            <SignIn
              mode={params.has('signup') ? 'signup' : 'signin'}
              onMode={(m) => location.assign(m === 'signup' ? '?signup' : '/')}
              onSignedIn={() => location.replace(id ? location.href : '/')}
            />
          </>
        ) : !worlds ? (
          !error && <p>Opening…</p>
        ) : w ? (
          params.has('tokens') ? (
            <Tokens world={w} />
          ) : (
            <Settings world={w} />
          )
        ) : (
          <>
            <p>
              {user?.email}{' '}
              <button
                className="link"
                onClick={() =>
                  signOut().then(
                    () => location.replace('/'),
                    (e) => fail(explain(e)),
                  )
                }
              >
                Sign out
              </button>
            </p>
            {id && <p role="alert">This world isn't available on this account.</p>}
            <h2>Your worlds</h2>
            {worlds.map((r) => (
              <section key={r.id}>
                <h3>{r.name}</h3>
                <div className="row">
                  <a href={'?world=' + r.id}>Enter world</a>
                  <a href={'?settings=' + r.id}>Settings</a>
                  <a href={'?tokens=' + r.id}>Tokens</a>
                </div>
              </section>
            ))}
            <NameForm
              label="Create world"
              run={async (name) => {
                const r = await call<Row>('POST', base, { name });
                location.assign('?settings=' + r.id);
              }}
            />
          </>
        )}
        {!w && (
          <section>
            <h2>Explore without saving</h2>
            <div className="row">
              <a href="?demo">Walk the demo</a>
              <a href="?library">Kind library</a>
            </div>
            <label>
              Default picture
              <select
                defaultValue={loadSettings().pixels}
                onChange={(e) => saveSettings({ pixels: PICTURES.find(([v]) => v === e.target.value)![0], pixelsChosen: true })}
              >
                {PICTURES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </section>
        )}
      </div>
    </main>
  );
}
