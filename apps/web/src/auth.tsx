import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Briefcase, Loader2 } from 'lucide-react';
import { api, authEvents, type User } from './api';
import { Loader } from './components/ui';

const AuthCtx = createContext<{ user: User; signOut: () => void } | null>(null);
export const useAuth = () => useContext(AuthCtx)!;

export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ loading: boolean; needsSetup: boolean; setupCode?: boolean; user: User | null }>({ loading: true, needsSetup: false, user: null });

  const refresh = () => api.status().then((s) => setState({ loading: false, ...s }));
  useEffect(() => {
    authEvents.onUnauthorized = () => setState((s) => ({ ...s, user: null }));
    refresh();
  }, []);

  if (state.loading) return <Loader label="Opening Job Hub" className="min-h-screen" />;
  const invite = /^\/join\/([^/]+)/.exec(window.location.pathname)?.[1];
  if (!state.user && invite) return <Join code={invite} onDone={(user) => { window.history.replaceState(null, '', '/'); setState({ loading: false, needsSetup: false, user }); }} />;
  if (!state.user) return <SignIn setup={state.needsSetup} needsCode={!!state.setupCode} onDone={(user) => setState({ loading: false, needsSetup: false, user })} />;

  const signOut = async () => { await api.logout(); setState((s) => ({ ...s, user: null })); };
  return <AuthCtx.Provider value={{ user: state.user, signOut }}>{children}</AuthCtx.Provider>;
}

function SignIn({ setup, needsCode, onDone }: { setup: boolean; needsCode: boolean; onDone: (u: User) => void }) {
  const [name, setName] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = setup ? await api.setup({ name, username, password, setupCode }) : await api.login({ username, password });
      onDone(user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form onSubmit={submit} className="animate-rise w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-[#fff] shadow-[0_10px_40px_-10px_rgb(139_92_246/0.8)]">
            <Briefcase size={22} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">{setup ? 'Set up Job Hub' : 'Welcome back'}</h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            {setup ? 'Create the owner account. You can add your assistant after.' : 'Sign in to manage applications.'}
          </p>
        </div>
        <div className="card space-y-4 p-6">
          {setup && needsCode && (
            <div>
              <label className="label">Setup code</label>
              <input className="input font-mono" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} autoComplete="off" placeholder="SETUP_CODE from your host's settings" />
            </div>
          )}
          {setup && (
            <div>
              <label className="label">Your name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Ifenna" />
            </div>
          )}
          <div>
            <label className="label">Username</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus={!setup} autoComplete="username" />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} placeholder={setup ? 'At least 8 characters' : ''} />
          </div>
          {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
          <button className="btn-primary w-full py-2.5" disabled={busy || !username || !password}>
            {busy && <Loader2 size={15} className="animate-spin" />} {setup ? 'Create account' : 'Sign in'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** A client's sign-up page, from the invite link the owner shares (/join/<code>). */
function Join({ code, onDone }: { code: string; onDone: (u: User) => void }) {
  const [invite, setInvite] = useState<{ clientName: string; fullName: string } | null>(null);
  const [bad, setBad] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.invite(code).then((i) => { setInvite(i); setName(i.fullName); }).catch((e) => setBad((e as Error).message));
  }, [code]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { onDone((await api.join({ code, name, username, password })).user); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  if (!invite && !bad) return <Loader label="Checking your invite" className="min-h-screen" />;
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form onSubmit={submit} className="animate-rise w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-[#fff] shadow-[0_10px_40px_-10px_rgb(139_92_246/0.8)]">
            <Briefcase size={22} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">{bad ? 'Invite not valid' : `Welcome, ${invite!.fullName.split(' ')[0]}`}</h1>
          <p className="mt-1.5 text-sm text-zinc-400">{bad || 'Create your sign-in to see your bio, your tasks and the applications made for you.'}</p>
        </div>
        {!bad && (
          <div className="card space-y-4 p-6">
            <div>
              <label className="label">Your name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="label">Choose a username</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
            </div>
            <div>
              <label className="label">Choose a password</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" />
            </div>
            {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
            <button className="btn-primary w-full py-2.5" disabled={busy || !username || !password}>
              {busy && <Loader2 size={15} className="animate-spin" />} Create my sign-in
            </button>
          </div>
        )}
        {bad && <p className="text-center text-sm"><a href="/" className="text-zinc-400 underline underline-offset-4 hover:text-zinc-200">Go to sign in</a></p>}
      </form>
    </div>
  );
}
