import { QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MutableSnapshot } from 'recoil';

import { TermatesShell, type ShellExtraWorkspace } from '@/app/TermatesShell';
import { AppProviders } from '@/app/providers/AppProviders';
import { LiveProviders } from '@/app/providers/LiveProviders';
import { Icon, Spinner } from '@/components';
import { WorkspaceGate } from '@/features/account';
import { selectedAgentIdState } from '@/features/agents';
import { DEMO_PROJECT_ID, DemoBackend, DemoBanner, DemoTermsGate, McpPanel } from '@/features/demo';
import { selectedProjectIdState } from '@/features/projects';
import { installTransport, uninstallTransport } from '@/lib/transport';

const DEMO_FOCUSED_AGENT_ID = 'demo-claude-dev';

interface DemoSession {
  backend: DemoBackend;
  queryClient: QueryClient;
}

const createSession = (): DemoSession => ({
  backend: new DemoBackend({ signupUrl: `${window.location.origin}/signup` }),
  queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
});

interface DemoRouteProps {
  children?: never;
}

/**
 * The real workspace UI on an in-browser backend. The backend is installed
 * on the transport seam before anything below it mounts, so no request ever
 * reaches the network.
 */
const DemoWorkspace: React.FC = () => {
  const [session] = useState(createSession);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    installTransport(session.backend);
    session.backend.start();
    setInstalled(true);

    return () => {
      session.backend.stop();
      uninstallTransport(session.backend);
      setInstalled(false);
    };
  }, [session]);

  const extraWorkspaces = useMemo<ShellExtraWorkspace[]>(
    () => [
      {
        icon: <Icon name="bolt" size={14} />,
        id: 'mcp',
        label: 'MCP',
        render: ({ agents, projectId }) => (
          <McpPanel agents={agents} backend={session.backend} projectId={projectId} />
        ),
      },
    ],
    [session.backend],
  );

  const initializeState = useCallback(({ set }: MutableSnapshot) => {
    set(selectedProjectIdState, DEMO_PROJECT_ID);
    set(selectedAgentIdState, DEMO_FOCUSED_AGENT_ID);
  }, []);

  if (!installed) {
    return (
      <main className="app-route-spinner">
        <Spinner size={24} />
      </main>
    );
  }

  return (
    <AppProviders initializeState={initializeState} queryClient={session.queryClient}>
      <div className="demo-layout">
        <DemoBanner />
        <div className="demo-layout__workspace">
          <WorkspaceGate>
            <LiveProviders>
              <TermatesShell extraWorkspaces={extraWorkspaces} />
            </LiveProviders>
          </WorkspaceGate>
        </div>
      </div>
    </AppProviders>
  );
};

export const DemoRoute: React.FC<DemoRouteProps> = () => (
  <DemoTermsGate>
    <DemoWorkspace />
  </DemoTermsGate>
);
