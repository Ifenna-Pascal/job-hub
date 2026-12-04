import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Briefcase, Loader2 } from 'lucide-react';
import { api, authEvents, type User } from './api';

const AuthCtx = createContext<{ user: User; signOut: () => void } | null>(null);
export const useAuth = () => useContext(AuthCtx)!;

export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ loading: boolean; needsSetup: boolean; setupCode?: boolean; user: User | null }>({ loading: true, needsSetup: false, user: null });

  const refresh = () => api.status().then((s) => setState({ loading: false, ...s }));
  useEffect(() => {
    authEvents.onUnauthorized = () => setState((s) => ({ ...s, user: null }));
    refresh();
  }, []);

  if (state.loading) return <div className="grid min-h-screen place-items-center"><Loader2 className="animate-spin text-zinc-600" /></div>;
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
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-violet-400 to-violet-700 text-white shadow-[0_10px_40px_-10px_rgb(139_92_246/0.8)]">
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
