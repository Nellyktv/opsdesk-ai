import { RequestError } from '../../api/client.api';
import t from '../i18n/ru.json';
const describe = (code: string) => (t.errors as Record<string, string>)[code] ?? t.error;
export const Problem = ({ error }: { error: unknown }) => {
  if (!error) return null;
  const data = error instanceof RequestError ? error.data : null;
  return (
    <div role="alert" className="alert">
      {data ? describe(data.code) : t.error}
      {data?.issues?.map((e, i) => (
        <div key={i}>
          {e.file} · {t.line} {e.line} · {e.field} {describe(e.code)}
        </div>
      ))}
    </div>
  );
};
