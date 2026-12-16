import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, UserCircle2, ChevronRight } from 'lucide-react';
import { getMe, logout } from '../api/auth.api';
import { getTarget } from '../api/cases.api';
import { getRuns } from '../api/runs.api';
import { LoginPage } from '../features/auth/LoginPage';
import { RunsPage } from '../features/runs/RunsPage';
import { ImportsPage } from '../features/imports/ImportsPage';
import { KnowledgePage } from '../features/knowledge/KnowledgePage';
import { NoticesPage } from '../features/cases/NoticesPage';
import { Problem } from '../shared/components/Problem';
import { ThemeSwitch } from '../shared/components/ThemeSwitch';
import { Brand } from '../shared/components/Brand';
import t from '../shared/i18n/ru.json';
import { showcase } from '../shared/viewer';
import { allowed } from './AllRoutes';
import { routePaths, readRoute } from './routePaths';

export const AppRouter = () => {
  const cache = useQueryClient();
  const session = useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) => getMe(signal),
    retry: false,
    enabled: !showcase,
  });
  const user = showcase ? 'guest' : session.data?.user;
  const [route, setRoute] = useState(readRoute);
  const [selected, setSelected] = useState('');
  const [doc, setDoc] = useState('');
  useEffect(() => {
    const change = () => {
      setDoc('');
      setRoute(readRoute());
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const runs = useQuery({
    queryKey: ['runs', user],
    queryFn: ({ signal }) => getRuns(signal),
    enabled: !!user,
    refetchInterval: showcase ? false : 20000,
  });
  const target = useQuery({
    queryKey: ['target', user, route.ticket],
    queryFn: ({ signal }) => getTarget(route.ticket, signal),
    enabled: !!user && !!route.ticket,
  });
  const leave = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      cache.clear();
      history.replaceState(null, '', location.pathname);
      location.reload();
    },
  });
  if (!showcase && session.isPending) return <main className="login">{t.loading}</main>;
  if (!user) return <LoginPage onLogin={() => void session.refetch()} />;
  const nav = allowed(user);
  const page = nav.find((r) => r.id === route.page)?.id ?? 'runs';
  const versions = runs.data ?? [];
  const runId =
    target.data?.runId ??
    (versions.some((v) => v.id === selected) ? selected : (versions[0]?.id ?? ''));
  const handleSelect = (id: string) => {
    setSelected(id);
    setDoc('');
    if (route.ticket) location.hash = routePaths.runs;
  };
  const handleImport = async (id: string) => {
    await cache.invalidateQueries({ queryKey: ['runs'] });
    handleSelect(id);
    location.hash = routePaths.runs;
  };
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          {nav.map(({ id, Icon }) => (
            <a key={id} href={routePaths[id]} aria-current={page === id ? 'page' : undefined}>
              <Icon />
              {t[id]}
            </a>
          ))}
        </nav>
        <div className="identity">
          <UserCircle2 />
          <span>{t[user]}</span>
          <button
            className="icon"
            title={session.data?.demo ? t.switch : t.leave}
            aria-label={t.leave}
            disabled={leave.isPending}
            onClick={() => (showcase ? location.assign('/') : leave.mutate())}
          >
            <LogOut />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <span>{showcase ? t.demo : session.data?.demo ? t.organization : t.office}</span>
          <ChevronRight />
          <strong>{t[page]}</strong>
          {(showcase || session.data?.demo) && (
            <small className="demo">{showcase ? t.viewOnly : t.demo}</small>
          )}
          <ThemeSwitch />
        </header>
        <main className="content">
          <Problem error={runs.error || target.error || leave.error} />
          {page === 'imports' && <ImportsPage onImport={handleImport} />}
          {page === 'knowledge' && <KnowledgePage />}
          {page === 'notices' && <NoticesPage />}
          {(page === 'runs' || page === 'cases') &&
            (runs.isPending || (route.ticket && target.isPending) ? (
              <p>{t.loading}</p>
            ) : (
              <RunsPage
                user={user}
                versions={versions}
                id={runId}
                onSelect={handleSelect}
                tasks={page === 'cases'}
                doc={target.data?.doc ?? doc}
                onDoc={(value) => {
                  if (route.ticket) {
                    setSelected(runId);
                    history.replaceState(null, '', routePaths.runs);
                    setRoute(readRoute());
                  }
                  setDoc(value);
                }}
              />
            ))}
        </main>
      </div>
    </div>
  );
};
