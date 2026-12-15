import { useQuery, useMutation } from '@tanstack/react-query';
import { getNotices, retry } from '../../api/notices.api';
import { routePaths } from '../../routes/routePaths';
import { Problem } from '../../shared/components/Problem';
import t from '../../shared/i18n/ru.json';

export const NoticesPage = () => {
  const list = useQuery({
    queryKey: ['notices'],
    queryFn: ({ signal }) => getNotices(signal),
    refetchInterval: 4000,
  });
  const repeat = useMutation({ mutationFn: retry, onSuccess: () => void list.refetch() });
  return (
    <div className="stack">
      <h1>{t.notices}</h1>
      <p>{t.noticeHelp}</p>
      <Problem error={list.error || repeat.error} />
      {list.isPending ? t.loading : !list.data?.length && t.noNotices}
      {list.data?.map((n) => (
        <div className="block row" key={n.id}>
          <a href={routePaths.case + n.ticketId}>
            {t.event} · {n.id.slice(0, 8)}
          </a>
          <b>{t[n.team]}</b>
          <span>{t[n.state]}</span>
          {(n.state === 'failed' || n.state === 'queued') && (
            <button disabled={repeat.isPending} onClick={() => repeat.mutate(n.id)}>
              {t.retry}
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
