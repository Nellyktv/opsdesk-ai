import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, FileSpreadsheet } from 'lucide-react';
import { fieldMap, MAX_BYTES, profileSchema, periodSchema, type Upload } from '@opsdesk/shared';
import { RequestError } from '../../api/client.api';
import { preview } from '../../api/imports.api';
import { Problem } from '../../shared/components/Problem';
import t from '../../shared/i18n/ru.json';
import { Preview } from './Preview';

const KINDS = ['documents', 'payments'] as const;
const read = async (file: File) => {
  if (file.size > MAX_BYTES) throw new RequestError({ code: 'FILE_SIZE' });
  try {
    return {
      name: file.name,
      text: new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
    };
  } catch {
    throw new RequestError({ code: 'CSV' });
  }
};
interface Props {
  onImport: (id: string) => void;
}

export const ImportsPage = ({ onImport }: Props) => {
  const [profile, setProfile] = useState<Upload['profile']>('shop');
  const [start, setStart] = useState('2026-12-01');
  const [end, setEnd] = useState('2026-12-14');
  const check = useMutation({
    mutationFn: async (input: FormData | string) => {
      if (typeof input === 'string') return preview({ example: profileSchema.parse(input) });
      const file = (key: string) => {
        const value = input.get(key);
        if (!(value instanceof File)) throw new RequestError({ code: 'INVALID' });
        return read(value);
      };
      return preview({
        profile,
        start,
        end,
        documents: await file('documents'),
        payments: await file('payments'),
      });
    },
  });
  const submitButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (check.data) {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: 'start' });
    } else if (trigger.current && !check.isPending) {
      trigger.current.focus();
      trigger.current = null;
    }
  }, [check.data, check.isPending]);
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    trigger.current = submitButton.current;
    check.mutate(new FormData(e.currentTarget));
  };
  return (
    <div className="stack">
      <h1 ref={title} tabIndex={-1}>
        {t.importTitle}
      </h1>
      {check.data && (
        <Preview data={check.data} onCancel={() => check.reset()} onImport={onImport} />
      )}
      <div hidden={!!check.data}>
        <div className="stack">
          <section className="block stack">
            <h2>{t.samples}</h2>
            <div className="actions">
              {profileSchema.options.map((key) => (
                <button
                  key={key}
                  disabled={check.isPending}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    check.mutate(key);
                  }}
                >
                  <FileSpreadsheet />
                  {t[key]}
                </button>
              ))}
            </div>
          </section>
          <form onSubmit={handleSubmit} className="block stack">
            <h2>{t.upload}</h2>
            <p>{t.importHint}</p>
            <div className="fields">
              <label>
                {t.profile}
                <select
                  value={profile}
                  onChange={(e) => setProfile(periodSchema.shape.profile.parse(e.target.value))}
                >
                  {periodSchema.shape.profile.options.map((key) => (
                    <option key={key} value={key}>
                      {t[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.from}
                <input
                  type="date"
                  required
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                {t.to}
                <input
                  type="date"
                  min={start}
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            <div className="fields">
              {KINDS.map((key) => (
                <label key={key}>
                  {t[key]}
                  <input type="file" name={key} accept=".csv,text/csv" required />
                </label>
              ))}
            </div>
            <details>
              <summary>{t.mapping}</summary>
              {Object.entries(fieldMap[profile]).map(([key, value]) => (
                <p key={key}>
                  {t[key as keyof typeof fieldMap.shop]} → <code>{value}</code>
                </p>
              ))}
            </details>
            <Problem error={check.error} />
            <div>
              <button
                ref={submitButton}
                type="submit"
                className="primary"
                disabled={check.isPending}
              >
                {t.check}
                <ArrowRight />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
