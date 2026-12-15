import { useQuery } from '@tanstack/react-query';
import type { Account } from '@opsdesk/shared';
import { getRun } from '../../../api/runs.api';
export const useRun = (user: Account, id: string) =>
  useQuery({
    queryKey: ['run', user, id],
    queryFn: ({ signal }) => getRun(id, signal),
    enabled: !!id,
    refetchInterval: 15000,
  });
