import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { fieldMap } from '@opsdesk/shared';
import { preview, confirm } from '../../api/imports.api';
import { money, date } from '../../shared/utils/display';
import { Problem } from '../../shared/components/Problem';
import styles from './Preview.module.css';
import t from '../../shared/i18n/ru.json';
interface Props {
  data: Awaited<ReturnType<typeof preview>>;
  onImport: (id: string) => void;
  onCancel: () => void;
}

export const Preview = ({ data, onImport, onCancel }: Props) => {
  const [allowEmpty, setAllowEmpty] = useState(false);
  const save = useMutation({
    mutationFn: () => confirm(data.id, allowEmpty),
    onSuccess: (res) => onImport(res.id),
  });
  const f = fieldMap[data.profile];
  return (
    <section className="block stack">
      <div className="row">
        <h2>{t.preview}</h2>
        <span>
          {t[data.profile]} · {date(data.start)} – {date(data.end)}
        </span>
      </div>
      <div className="hint">{data.same ? t.same : data.base ? t.replace : t.diffHint}</div>
      <div className={'fields ' + styles.previewTotals}>
        {(['expected', 'paid', 'difference', 'count'] as const).map((key) => (
          <div key={key}>
            {t[key]}
            <h3>{key === 'count' ? data.totals.count : money(data.totals[key])}</h3>
          </div>
        ))}
      </div>
      {data.base > 0 && !data.same && (
        <details open>
          <summary>
            {t.changes} · {data.changes.length}
          </summary>
          <div className="scroll" tabIndex={0} role="region" aria-label={t.changes}>
            {data.changes.map((c) => (
              <p key={c.id}>
                {c.id} · {c.before === null ? '—' : money(c.before)} →{' '}
                {c.after === null ? '—' : money(c.after)}
              </p>
            ))}
            {!data.changes.length && t.noChanges}
          </div>
        </details>
      )}
      <div className="row">
        <h3>{t.firstFive}</h3>
        <span>
          {t.documentCount} {data.documentCount}
        </span>
      </div>
      {(['documents', 'payments'] as const).map((key, i) => {
        const labels = [
          t.line,
          f.id,
          ...(i ? [f.operation, f.date, f.paid] : [f.sku, f.due, f.expected]),
        ];
        return (
          <div key={key}>
            <h3 id={key}>
              {t[key]} · {data.files[i]}
            </h3>
            <div
              className={'scroll ' + styles.previewRows}
              tabIndex={0}
              role="region"
              aria-labelledby={key}
            >
              <table aria-labelledby={key}>
                <thead>
                  <tr>
                    {labels.map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data[key].map((row) => (
                    <tr key={row.line}>
                      {[row.line, row.id, row.operation ?? row.sku, row.date, row.amount].map(
                        (value, index) => (
                          <td key={labels[index]} data-label={labels[index]}>
                            {value}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {data.empty && (
        <label className="actions">
          <input
            type="checkbox"
            checked={allowEmpty}
            onChange={(e) => setAllowEmpty(e.target.checked)}
          />
          {t.empty}
        </label>
      )}
      <Problem error={save.error} />
      <div className="actions">
        <button disabled={save.isPending} onClick={onCancel}>
          {t.cancel}
        </button>
        <button
          className="primary"
          disabled={save.isPending || (data.empty && !allowEmpty)}
          onClick={() => save.mutate()}
        >
          {data.same ? t.open : t.confirm}
        </button>
      </div>
    </section>
  );
};
