import { useRef, useState } from 'react';
import { ChevronRight, Search, ChevronLeft } from 'lucide-react';
import { discrepancySchema, stateSchema, teamSchema, type Detail } from '@opsdesk/shared';
import t from '../../../shared/i18n/ru.json';
import { money } from '../../../shared/utils/display';
import { COLUMNS, METRICS, PAGE_SIZE } from '../RunsPage.constants';
import styles from '../RunsPage.module.css';

interface Props {
  run: Detail;
  tasks: boolean;
  onlyIssues: boolean;
  onToggle: (value: boolean) => void;
  onOpen: (doc: string) => void;
}

export const RunSummary = ({ run, tasks, onlyIssues, onToggle, onOpen }: Props) => {
  const searchField = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [kind, setKind] = useState('');
  const [team, setTeam] = useState('');
  const [page, setPage] = useState(0);
  const { rows, totals } = run;
  const hasFilters = (!tasks && onlyIssues) || search || kind || state || team;
  const handleReset = () => {
    searchField.current?.focus();
    setSearch('');
    setKind('');
    setState('');
    setTeam('');
    onToggle(false);
    setPage(0);
  };
  const filtered = rows.filter(
    (row) =>
      (tasks ? row.ticket : !onlyIssues || row.difference !== 0) &&
      (!kind || row.status === kind) &&
      (!state || row.ticket?.state === state) &&
      (!team || row.ticket?.team === team) &&
      row.id.toLowerCase().includes(search.toLowerCase().trim()),
  );
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  return (
    <>
      {totals && !tasks && (
        <div className={styles.metrics}>
          {METRICS.map(({ key, Icon }) => (
            <section key={key} data-kind={key}>
              <div className="row">
                {t[key]}
                <Icon />
              </div>
              <strong className={key === 'difference' && totals[key] < 0 ? 'negative' : ''}>
                {key === 'count' ? totals.count : money(totals[key])}
              </strong>
            </section>
          ))}
        </div>
      )}
      {tasks && run.removed.length > 0 && (
        <div className="block actions">
          {t.resolved}{' '}
          {run.removed.map((doc) => (
            <button className="link" key={doc} onClick={() => onOpen(doc)}>
              {doc}
            </button>
          ))}
        </div>
      )}
      <section className={styles.sheet}>
        <div className={styles.toolbar}>
          <div className="row">
            <h2 aria-live="polite" aria-atomic="true">
              {tasks ? t.cases : t.details} <small>{filtered.length}</small>
            </h2>
            {!tasks && totals && (
              <div className={styles.split}>
                <span>
                  {t.down} <b className="negative">{money(totals.down)}</b>
                </span>
                <span>
                  {t.up} <b>{money(totals.up)}</b>
                </span>
              </div>
            )}
          </div>
          <div className={styles.filters}>
            {!tasks && (
              <div className={styles.segment}>
                {[false, true].map((value) => (
                  <button
                    key={String(value)}
                    aria-pressed={onlyIssues === value}
                    onClick={() => {
                      if (!value) setKind('');
                      onToggle(value);
                      setPage(0);
                    }}
                  >
                    {value ? t.onlyIssues : t.all}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.search}>
              <Search />
              <input
                ref={searchField}
                placeholder={t.search}
                aria-label={t.search}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </div>
            <select
              aria-label={t.discrepancy}
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                if (event.target.value && !tasks) onToggle(true);
                setPage(0);
              }}
            >
              <option value="">{t.discrepancy}</option>
              {discrepancySchema.options.map((key) => (
                <option key={key} value={key}>
                  {t[key]}
                </option>
              ))}
            </select>
            <select
              aria-label={t.state}
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{t.state}</option>
              {stateSchema.options.map((k) => (
                <option key={k} value={k}>
                  {t[k]}
                </option>
              ))}
            </select>
            <select
              aria-label={t.team}
              value={team}
              onChange={(e) => {
                setTeam(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{t.team}</option>
              {teamSchema.options.map((k) => (
                <option key={k} value={k}>
                  {t[k]}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button className={styles.reset} onClick={handleReset}>
                {t.resetFilters}
              </button>
            )}
          </div>
        </div>
        {totals?.count === 0 && <div className="hint">{t.nothing}</div>}
        {filtered.length ? (
          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  {COLUMNS.map((k) => (
                    <th key={k}>{t[k]}</th>
                  ))}
                  <th>
                    <span className="visuallyHidden">{t.open}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((r) => (
                  <tr key={r.id} onClick={() => onOpen(r.id)}>
                    <th scope="row">
                      <button className="link">{r.id}</button>
                    </th>
                    <td data-label={t.expected}>{money(r.expected)}</td>
                    <td data-label={t.paid}>{money(r.paid)}</td>
                    <td
                      data-label={t.difference}
                      className={r.difference < 0 ? 'negative' : r.difference > 0 ? 'positive' : ''}
                    >
                      {r.difference > 0 ? '+' : ''}
                      {money(r.difference)}
                    </td>
                    <td data-label={t.status}>
                      <span className="badge" data-status={r.status}>
                        {t[r.status]}
                      </span>
                    </td>
                    <td data-label={t.state}>
                      {r.ticket ? (
                        <div>
                          {t[r.ticket.state]}
                          {r.ticket.team && <small>{t[r.ticket.team]}</small>}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <ChevronRight />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">{tasks && !rows.some((r) => r.ticket) ? t.noTask : t.noData}</div>
        )}
        {filtered.length > PAGE_SIZE && (
          <div className="actions">
            <button aria-label={t.back} disabled={!current} onClick={() => setPage(current - 1)}>
              <ChevronLeft />
            </button>
            {current + 1} / {Math.ceil(filtered.length / PAGE_SIZE)}
            <button
              aria-label={t.next}
              disabled={(current + 1) * PAGE_SIZE >= filtered.length}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </section>
    </>
  );
};
