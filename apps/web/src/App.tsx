import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from './routes/AppRouter';
import './shared/global.css';
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true, gcTime: 0 } },
});
export const App = () => (
  <QueryClientProvider client={client}>
    <AppRouter />
  </QueryClientProvider>
);
