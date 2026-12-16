import { useState } from 'react';
import { CalendarDays, Upload, Sparkles } from 'lucide-react';
import type { Viewer } from '../../shared/viewer';
import { accounts, type Version } from '@opsdesk/shared';
import { versionName } from '../../shared/utils/display';
import { Problem } from '../../shared/components/Problem';
import { Panel } from '../../shared/components/Panel';
import { Assistant } from '../assistant/Assistant';
import { CardPanel } from '../cases/CardPanel';
import { routePaths } from '../../routes/routePaths';
import t from '../../shared/i18n/ru.json';
import { useRun } from './hooks/useRun';
import { RunSummary } from './components/RunSummary';
import styles from './RunsPage.module.css';

interface Props {
  user: Viewer;
  versions: Version[];
  id: string;
  tasks: boolean;
  doc: string;
  onSelect: (id: string) => void;
  onDoc: (doc: string) => void;
}

export const RunsPage = ({ user, versions, id, tasks, doc, onSelect, onDoc }: Props) => {
  const run = useRun(user, id);
  const [assistant, setAssistant] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const handleOpen = (key: string) => {
    setAssistant(false);
    onDoc(key);
  };
  return (
    <div className="stack">
      <div className="row">
        <h1>{tasks ? t.cases : t.title}</h1>
        <div className="actions">
          {id && (
            <button onClick={() => setAssistant(true)}>
              <Sparkles />
              {t.askButton}
            </button>
          )}
          {user === 'accountant' && (
            <a href={routePaths.imports} className="primary button">
              <Upload />
              {t.importButton}
            </a>
          )}
        </div>
      </div>
      {id ? (
        <div className={styles.period}>
          <CalendarDays />
          <select aria-label={t.choosePeriod} value={id} onChange={(e) => onSelect(e.target.value)}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {versionName(v)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="block">{t.noRuns}</div>
      )}
      {user !== 'guest' && accounts[user].team && <p>{t.deptOnly}</p>}
      <Problem error={run.error} />
      {run.isFetching && !run.data && <p>{t.loading}</p>}
      {run.data && (
        <>
          {!run.data.active && <div className="hint">{t.readOnly}</div>}
          <RunSummary
            key={id + String(tasks)}
            run={run.data}
            tasks={tasks}
            onlyIssues={onlyIssues}
            onToggle={setOnlyIssues}
            onOpen={handleOpen}
          />
          {doc && (
            <CardPanel
              key={id + doc}
              id={id}
              doc={doc}
              user={user}
              onClose={() => onDoc('')}
              onOpen={handleOpen}
            />
          )}
          {assistant && (
            <Panel title={t.assistant} onClose={() => setAssistant(false)}>
              <Assistant id={id} onOpen={handleOpen} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
};
