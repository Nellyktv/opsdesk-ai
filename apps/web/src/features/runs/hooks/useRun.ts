import { useQuery } from '@tanstack/react-query';
import type { Viewer } from '../../../shared/viewer';
import { getRun } from '../../../api/runs.api';
export const useRun = (user: Viewer, id: string) =>
  useQuery({
    queryKey: ['run', user, id],
    queryFn: ({ signal }) => getRun(id, signal),
    enabled: !!id,
    refetchInterval: user === 'guest' ? false : 15000,
  });
