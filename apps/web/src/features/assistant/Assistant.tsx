import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { feedbackSchema } from '@opsdesk/shared';
import { showcase } from '../../shared/viewer';
import { ask, feedback } from '../../api/assistant.api';
import { Problem } from '../../shared/components/Problem';
import { money } from '../../shared/utils/display';
import t from '../../shared/i18n/ru.json';
import { GuideView } from '../../shared/components/GuideView';

interface Props {
  id: string;
  doc?: string;
  onOpen: (doc: string) => void;
  onDraft?: (text: string) => void;
}

export const Assistant = ({ id, doc, onOpen, onDraft }: Props) => {
  const [text, setText] = useState('');
  const answer = useMutation({ mutationFn: (q: string) => ask(id, q, doc) });
  const rate = useMutation({
    mutationFn: (value: string) => feedback(answer.data?.id ?? '', value),
  });
  const data = answer.data;
  const handleAsk = (value: string) => {
    rate.reset();
    setText(value);
    answer.mutate(value);
  };
  return (
    <div className="stack compact">
      <div className="actions">
        {(doc ? [t.how, t.write] : [t.quick]).map((q) => (
          <button className="chip" key={q} disabled={answer.isPending} onClick={() => handleAsk(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk(text.trim());
        }}
      >
        <input
          required
          maxLength={600}
          placeholder={t.placeholder}
          aria-label={t.question}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="primary" disabled={!text.trim() || answer.isPending} aria-label={t.send}>
          <Send />
        </button>
      </form>
      <Problem error={answer.error || rate.error} />
      {answer.isPending && t.loading}
      {data && (
        <div className="stack compact" aria-live="polite">
          <small>{t[data.provider ?? data.mode]}</small>
          {data.intent === 'clarify' ? (
            <p>{t.clarify}</p>
          ) : (
            <>
              {data.total !== null && (
                <h3>
                  {t.summary} · {money(data.total)}
                </h3>
              )}
              <div className="scroll">
                {data.facts.map((f) => (
                  <div className="fact" key={f.id}>
                    <button className="link" onClick={() => onOpen(f.id)}>
                      {f.id}
                    </button>{' '}
                    · {t[f.status]} · <b>{money(f.difference)}</b>
                    <small>
                      {t.expected} {money(f.expected)} · {t.paid} {money(f.paid)}
                    </small>
                  </div>
                ))}
              </div>
              {data.facts.some((f) => f.difference !== 0) ? <p>{t.unknown}</p> : <p>{t.nothing}</p>}
              {data.guide ? (
                <GuideView guide={data.guide} step={data.step} />
              ) : (
                data.intent !== 'summary' && data.facts[0]?.difference !== 0 && <p>{t.noGuide}</p>
              )}
              {data.draft && (
                <div className="hint">
                  {data.draft}
                  {onDraft && (
                    <button onClick={() => onDraft(data.draft ?? '')}>{t.useDraft}</button>
                  )}
                </div>
              )}
            </>
          )}
          {!showcase &&
            (rate.isSuccess ? (
              <p>{t.thanks}</p>
            ) : (
              <details>
                <summary>{t.feedback}</summary>
                <div className="actions">
                  {feedbackSchema.options.map((k) => (
                    <button key={k} disabled={rate.isPending} onClick={() => rate.mutate(k)}>
                      {t[k]}
                    </button>
                  ))}
                </div>
              </details>
            ))}
        </div>
      )}
    </div>
  );
};
