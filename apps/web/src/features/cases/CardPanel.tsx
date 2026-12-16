import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { accounts, teamSchema, type Action, type Card, type Guide } from '@opsdesk/shared';
import type { Viewer } from '../../shared/viewer';
import { Sparkles } from 'lucide-react';
import { getCard, saveAction } from '../../api/cases.api';
import { Problem } from '../../shared/components/Problem';
import { Panel } from '../../shared/components/Panel';
import { routePaths } from '../../routes/routePaths';
import { date, money } from '../../shared/utils/display';
import { useGuides } from '../../shared/hooks/useGuides';
import { GuideView } from '../../shared/components/GuideView';
import { Assistant } from '../assistant/Assistant';
import t from '../../shared/i18n/ru.json';

interface Props {
  user: Viewer;
  id: string;
  doc: string;
  onClose: () => void;
  onOpen: (doc: string) => void;
}
interface WorkProps extends Props {
  card: Card;
  guide?: Guide;
}

const Work = ({ user, id, doc, card, guide, onOpen }: WorkProps) => {
  const { ticket, row } = card;
  const manager = user !== 'guest' && !accounts[user].team;
  const [team, setTeam] = useState(guide?.team ?? 'finance');
  const [note, setNote] = useState('');
  const noteField = useRef<HTMLTextAreaElement>(null);
  const cache = useQueryClient();
  const edit = useMutation({
    mutationFn: (action: Action['action']) =>
      saveAction(ticket?.id ?? '', { action, revision: ticket?.revision ?? 0, team, note }),
    onSuccess: async () => {
      setNote('');
      await cache.invalidateQueries({ queryKey: ['card'] });
      await cache.invalidateQueries({ queryKey: ['run'] });
      await cache.invalidateQueries({ queryKey: ['runs'] });
    },
  });
  const canAssign = manager && ticket?.state === 'new';
  const canSubmit = user === ticket?.worker && ticket.state === 'working';
  const canReview = manager && ticket?.state === 'review';
  const actions: Action['action'][] = canAssign
    ? ['assign']
    : canSubmit
      ? ['submit']
      : canReview
        ? ['return', 'close']
        : user !== 'guest' && !manager && ticket?.team && ticket.state === 'new'
          ? ['take']
          : [];
  const link = ticket ? '\n' + new URL(routePaths.case + ticket.id, location.origin).href : '';
  const handleDraft = (text: string) => {
    setNote(
      [
        t[team] + ' · ' + doc,
        row ? t.expected + ' ' + money(row.expected) + ' · ' + t.paid + ' ' + money(row.paid) : '',
        text.replace(/\.$/u, ''),
        guide
          ? guide.id.toUpperCase() +
            ' ' +
            guide.version +
            ' · ' +
            t.step +
            ' ' +
            (guide.steps.indexOf(text) + 1)
          : '',
        card.sources
          .slice(0, 4)
          .map((s) => card.files[s.operation ? 1 : 0] + ', ' + t.line + ' ' + s.line)
          .join(' · '),
      ]
        .join('. ')
        .slice(0, 1200 - link.length) + link,
    );
    noteField.current?.focus({ preventScroll: true });
    noteField.current?.scrollIntoView({ block: 'center' });
  };
  return (
    <>
      {ticket && (
        <section className="block stack compact">
          <div className="row">
            <h3>{t[ticket.state]}</h3>
            <span>
              {ticket.worker ? t[ticket.worker] : ticket.team ? t[ticket.team] : t.noTeam}
            </span>
          </div>
          {card.active && !!actions.length && (
            <>
              {canAssign && (
                <label>
                  {t.team}
                  <select
                    value={team}
                    onChange={(e) => {
                      const next = teamSchema.parse(e.target.value);
                      const prefix = t[team] + ' · ';
                      if (note.startsWith(prefix))
                        setNote(t[next] + ' · ' + note.slice(prefix.length));
                      setTeam(next);
                    }}
                  >
                    {teamSchema.options.map((k) => (
                      <option key={k} value={k}>
                        {t[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {actions[0] !== 'take' && (
                <label>
                  {canAssign ? t.draft : t.note}
                  <textarea
                    ref={noteField}
                    required={!canAssign}
                    rows={4}
                    value={note}
                    maxLength={1200}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              )}
              {canAssign && guide?.steps[1] && (
                <button className="link" onClick={() => handleDraft(guide.steps[1] ?? '')}>
                  {t.suggest}
                </button>
              )}
              <div className="actions">
                {actions.map((a) => (
                  <button
                    className={a === 'return' ? '' : 'primary'}
                    key={a}
                    disabled={
                      edit.isPending ||
                      (a === 'assign' && team === ticket.team) ||
                      ((canSubmit || canReview) && !note.trim())
                    }
                    onClick={() => edit.mutate(a)}
                  >
                    {t[a]}
                  </button>
                ))}
              </div>
              <Problem error={edit.error} />
            </>
          )}
        </section>
      )}
      {row && (
        <section className="stack compact">
          <h3>
            <Sparkles /> {t.assistant}
          </h3>
          <Assistant
            id={id}
            doc={doc}
            onOpen={onOpen}
            onDraft={canAssign && card.active ? handleDraft : undefined}
          />
        </section>
      )}
      {guide && (
        <details>
          <summary>
            {t.guide} · {guide.title}
          </summary>
          <GuideView guide={guide} />
        </details>
      )}
      {ticket && (
        <section>
          <h3>{t.history}</h3>
          {ticket.history
            .slice()
            .reverse()
            .map((entry, i) => (
              <div className="fact" key={i}>
                <b>{t.events[entry.action]}</b> {entry.team && t[entry.team]}
                <small>
                  v{entry.version} · {t[entry.user]} · {new Date(entry.at).toLocaleString('ru-RU')}
                </small>
                {entry.note && <p>{entry.note}</p>}
              </div>
            ))}
        </section>
      )}
    </>
  );
};

export const CardPanel = (props: Props) => {
  const { user, id, doc, onClose } = props;
  const query = useQuery({
    queryKey: ['card', user, id, doc],
    queryFn: ({ signal }) => getCard(id, doc, signal),
  });
  const guides = useGuides();
  const card = query.data;
  return (
    <Panel title={doc} onClose={onClose}>
      <Problem error={query.error || guides.error} />
      {query.isPending && t.loading}
      {card && (
        <>
          {!card.active && <div className="hint">{t.readOnly}</div>}
          {card.row && (
            <>
              <div className="row">
                <span className="badge" data-status={card.row.status}>
                  {t[card.row.status]}
                </span>
                <h2>{money(card.row.difference)}</h2>
              </div>
              <div className="hint">
                {t.paid} − {t.expected} = {t.difference}
                <div>
                  {money(card.row.paid)} − {money(card.row.expected)} = {money(card.row.difference)}
                </div>
              </div>
              <section>
                <h3>
                  {t.source} · v{card.version}
                </h3>
                {card.sources.map((s, i) => (
                  <div key={i} className="fact">
                    <div className="row">
                      <b>{s.operation ?? s.sku}</b>
                      <span>{s.amount} ₽</span>
                    </div>
                    <small>
                      {date(s.date)} · {card.files[s.operation ? 1 : 0]}, {t.line} {s.line}
                    </small>
                  </div>
                ))}
                {card.row.status === 'missing' && (
                  <p>
                    {t.absent} · {card.files[1]}
                  </p>
                )}
              </section>
            </>
          )}
          {!guides.isPending && (
            <Work
              {...props}
              key={card.ticket?.revision}
              card={card}
              guide={guides.data?.find((g) => g.id === card.row?.status)}
            />
          )}
        </>
      )}
    </Panel>
  );
};
