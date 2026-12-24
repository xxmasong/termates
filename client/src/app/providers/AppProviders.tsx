import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RecoilRoot, type MutableSnapshot } from 'recoil';

const defaultQueryClient = new QueryClient();

interface AppProvidersProps {
  children: ReactNode;
  /** A separate cache, so data from one backend never shows up under another. */
  queryClient?: QueryClient;
  initializeState?: (snapshot: MutableSnapshot) => void;
}

export const AppProviders: React.FC<AppProvidersProps> = ({
  children,
  initializeState,
  queryClient = defaultQueryClient,
}) => (
  <RecoilRoot initializeState={initializeState}>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </RecoilRoot>
);
