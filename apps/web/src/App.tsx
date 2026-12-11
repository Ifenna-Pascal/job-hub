import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  Activity as ActivityIcon, Briefcase, ChevronDown, Eye, Globe, Inbox, KanbanSquare, KeyRound, LayoutDashboard, Library, ListChecks, MessagesSquare, ListTodo, LogOut, Menu, Moon, Radar, Settings as SettingsIcon, Sun, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { api, TRACKS, type Client, type Track } from './api';
import { useAuth } from './auth';
import { Field, Modal, TRACK_META, trackPath, useToast } from './components/ui';
import Overview from './pages/Overview';
import InfoBank from './pages/InfoBank';
import Sites from './pages/Sites';
import SiteDetail from './pages/SiteDetail';
import Scout from './pages/Scout';
import Applications from './pages/Applications';
import Interviews from './pages/Interviews';
import InterviewPrep from './pages/InterviewPrep';
import Earnings from './pages/Earnings';
import ActivityPage from './pages/Activity';
import Settings from './pages/Settings';
import Planner from './pages/Planner';
import Clients, { CLIENT_STATUS } from './pages/Clients';
import ClientDashboard from './pages/ClientDashboard';

const TRACK_NAV = [
  { path: 'planner', label: 'Task Planner', icon: ListChecks },
  { path: 'scout', label: 'Job Scout', icon: Radar },
  { path: 'applications', label: 'Applications', icon: KanbanSquare },
  { path: 'interviews', label: 'Interview Prep', icon: MessagesSquare },
  { path: 'sites', label: 'Job Sites', icon: Globe },
  { path: 'bank', label: 'Info Bank', icon: Library },
  { path: 'earnings', label: 'Earnings', icon: Wallet },
];

type Theme = 'dark' | 'light';
function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.classList.contains('light') ? 'light' : 'dark'));
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f6f5fb' : '#07070a');
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'light' ? 'dark' : 'light'))] as const;
}

function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const light = theme === 'light';
  return (
    <button className="btn-ghost px-2" onClick={toggle} aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'} title={light ? 'Dark mode' : 'Light mode'}>
      {light ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition ${
    isActive ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06)]' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
  }`;

/** Clients in the sidebar: all of them for the owner, the assigned ones for staff. */
function useSidebarClients() {
  const { pathname } = useLocation();
  const [clients, setClients] = useState<Client[]>([]);
  const onClients = pathname.startsWith('/clients');
  useEffect(() => { api.clients().then(setClients).catch(() => {}); }, [onClients]);
  return clients.filter((c) => c.status !== 'done').sort((a, b) => a.name.localeCompare(b.name));
}

function UserBox() {
  const { user, signOut } = useAuth();
  const [pw, setPw] = useState(false);
  return (
    <>
    <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.07] text-xs font-semibold text-zinc-200">{user.name.slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-zinc-100">{user.name}</p>
        <p className="text-[11px] text-zinc-500 capitalize">{user.role === 'assistant' ? 'Staff' : user.role}</p>
      </div>
      {user.role === 'client' && <button className="btn-ghost px-2" title="Change password" onClick={() => setPw(true)}><KeyRound size={15} /></button>}
      <button className="btn-ghost px-2" title="Sign out" onClick={signOut}><LogOut size={15} /></button>
    </div>
    {pw && <PasswordModal onClose={() => setPw(false)} />}
    </>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.changePassword(cur, next); toast('Password changed'); onClose(); }
    catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };
  return (
    <Modal title="Change your password" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !cur || next.length < 8} onClick={save}>{busy ? 'Saving…' : 'Change password'}</button></>}>
      <div className="space-y-4">
        <Field label="Current password"><input autoFocus className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password"><input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" /></Field>
      </div>
    </Modal>
  );
}

const COLLAPSED_KEY = 'jh.nav.collapsed';
const readCollapsed = (): string[] => { try { return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]'); } catch { return []; } };

/** Which sidebar sections are folded, remembered on this device. */
function useCollapsed() {
  const [closed, setClosed] = useState<string[]>(readCollapsed);
  const toggle = (id: string) => setClosed((c) => {
    const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
    return next;
  });
  return { isOpen: (id: string) => !closed.includes(id), toggle };
}

/** A sidebar section whose heading folds it away. */
function NavSection({ id, title, dot, badge, nav, children }: { id: string; title: string; dot?: string; badge?: number; nav: ReturnType<typeof useCollapsed>; children: ReactNode }) {
  const open = nav.isOpen(id);
  return (
    <div>
      <button
        onClick={() => nav.toggle(id)}
        aria-expanded={open}
        className="group mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-semibold tracking-[0.1em] text-zinc-500 uppercase transition hover:bg-white/[0.03] hover:text-zinc-300"
      >
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
        <span className="flex-1 text-left">{title}</span>
        {!open && !!badge && <span className="rounded-full bg-violet-500/15 px-1.5 font-mono text-[10px] tracking-normal text-violet-200">{badge}</span>}
        <ChevronDown size={14} className={`transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="flex min-h-0 flex-col gap-0.5 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const nav = useCollapsed();
  const clients = useSidebarClients();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-[#fff] shadow-[0_8px_24px_-8px_rgb(139_92_246/0.9)]">
          <Briefcase size={17} />
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Job Hub</p>
          <p className="text-[11px] text-zinc-500">Applications command centre</p>
        </div>
        <div className="ml-auto hidden lg:block"><ThemeToggle /></div>
      </div>

      <nav className="mt-7 flex flex-1 flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-0.5">
          <NavLink to="/" end className={linkCls} onClick={onNavigate}><LayoutDashboard size={17} /> Overview</NavLink>
        </div>
        <NavSection id="clients" title="Clients" dot="bg-emerald-400" nav={nav} badge={clients.reduce((n, c) => n + c.summary.inReview + c.summary.overdue, 0)}>
          <NavLink to="/clients" end className={linkCls} onClick={onNavigate}><Users size={17} /> All clients</NavLink>
          {clients.slice(0, 8).map((c) => (
            <NavLink key={c.id} to={`/clients/${c.id}`} className={linkCls} onClick={onNavigate}>
              <span className={`ml-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${CLIENT_STATUS[c.status].dot}`} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {c.summary.inReview + c.summary.overdue > 0 && <span className="rounded-full bg-violet-500/15 px-1.5 font-mono text-[10px] text-violet-200">{c.summary.inReview + c.summary.overdue}</span>}
            </NavLink>
          ))}
        </NavSection>
        {TRACKS.map((t: Track) => (
          <NavSection key={t} id={t} title={TRACK_META[t].label} dot={TRACK_META[t].dot} nav={nav}>
            {TRACK_NAV.map(({ path, label, icon: Icon }) => (
              <NavLink key={path} to={`/${trackPath(t)}/${path}`} className={linkCls} onClick={onNavigate}>
                <Icon size={17} /> {label}
              </NavLink>
            ))}
          </NavSection>
        ))}
        <NavSection id="workspace" title="Workspace" nav={nav}>
          <NavLink to="/activity" className={linkCls} onClick={onNavigate}><ActivityIcon size={17} /> Activity</NavLink>
          <NavLink to="/settings" className={linkCls} onClick={onNavigate}><SettingsIcon size={17} /> Settings</NavLink>
        </NavSection>
      </nav>

      <UserBox />
    </div>
  );
}

const CLIENT_NAV = [
  { path: 'overview', label: 'Overview', icon: Eye },
  { path: 'bio', label: 'My bio', icon: UserRound },
  { path: 'tasks', label: 'My tasks', icon: ListTodo },
  { path: 'backlog', label: 'Backlog', icon: Inbox },
  { path: 'applications', label: 'Applications', icon: KanbanSquare },
];

/** What a signed-in client sees: only their own workspace. */
function ClientSidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-[#fff] shadow-[0_8px_24px_-8px_rgb(139_92_246/0.9)]"><Briefcase size={17} /></div>
        <div>
          <p className="text-sm font-semibold text-white">Job Hub</p>
          <p className="text-[11px] text-zinc-500">Your job search workspace</p>
        </div>
        <div className="ml-auto hidden lg:block"><ThemeToggle /></div>
      </div>
      <nav className="mt-7 flex flex-1 flex-col gap-0.5">
        {CLIENT_NAV.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={`/${path}`} className={linkCls} onClick={onNavigate}><Icon size={17} /> {label}</NavLink>
        ))}
      </nav>
      <UserBox />
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const isClient = user.role === 'client';
  const SideNav = isClient ? ClientSidebar : Sidebar;
  // Switching tabs inside one client's dashboard keeps the page (and its header) in place.
  const pageKey = isClient ? 'client' : /^\/clients\/[^/]+/.exec(pathname)?.[0] ?? pathname;
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/[0.06] bg-black/20 px-3 py-5 backdrop-blur-xl lg:block">
        <SideNav />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-ink/80 px-4 py-3 backdrop-blur-xl lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-[#fff]"><Briefcase size={15} /></div>
          <span className="text-sm font-semibold text-white">Job Hub</span>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button className="btn-ghost px-2" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
        </div>
      </header>
      {open && (
        <div className="animate-fade-in fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
          <div className="animate-slide-in h-full w-72 border-r border-white/10 bg-panel px-3 py-5" onClick={(e) => e.stopPropagation()}>
            <button className="btn-ghost absolute top-4 right-3 px-2" onClick={() => setOpen(false)}><X size={18} /></button>
            <SideNav onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-10 lg:py-9">
        <div key={pageKey} className="animate-rise mx-auto max-w-6xl">
          {isClient ? (
            <Routes>
              <Route path="/:tab" element={<ClientDashboard />} />
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Routes>
          ) : (
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/clients/:id" element={<ClientDashboard />} />
            <Route path="/clients/:id/:tab" element={<ClientDashboard />} />
            <Route path="/:track/planner" element={<Planner />} />
            <Route path="/:track/bank" element={<InfoBank />} />
            <Route path="/:track/sites" element={<Sites />} />
            <Route path="/:track/sites/:id" element={<SiteDetail />} />
            <Route path="/:track/scout" element={<Scout />} />
            <Route path="/:track/applications" element={<Applications />} />
            <Route path="/:track/interviews/:id" element={<InterviewPrep />} />
            <Route path="/:track/interviews" element={<Interviews />} />
            <Route path="/:track/earnings" element={<Earnings />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
          )}
        </div>
      </main>
    </div>
  );
}
