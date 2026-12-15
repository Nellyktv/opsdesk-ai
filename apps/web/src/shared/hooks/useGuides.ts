import { useQuery } from '@tanstack/react-query';
import { getGuides } from '../../api/knowledge.api';
export const useGuides = () =>
  useQuery({ queryKey: ['guides'], queryFn: ({ signal }) => getGuides(signal) });
