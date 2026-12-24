/**
 * The seam every network call goes through. Normally it is a pass-through to
 * fetch, EventSource and WebSocket; the /demo route installs an in-browser
 * backend here so the same UI runs with no server at all.
 */

export const SOCKET_STATE = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
} as const;

export interface SocketMessageEvent {
  data: string;
}

/** The part of the browser WebSocket the client uses. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'error' | 'close', listener: () => void): void;
  addEventListener(type: 'message', listener: (event: SocketMessageEvent) => void): void;
}

export interface Transport {
  fetch(input: string, init?: RequestInit): Promise<Response>;
  /** A GraphQL subscription; returns the unsubscribe function. */
  subscribe(query: string, variables: unknown, onData: (data: unknown) => void): () => void;
  openSocket(): SocketLike;
}

let installed: Transport | null = null;

export const installTransport = (transport: Transport): void => {
  installed = transport;
};

export const uninstallTransport = (transport: Transport): void => {
  if (installed === transport) {
    installed = null;
  }
};

/** The installed in-browser backend, or null when the app talks to a server. */
export const getInstalledTransport = (): Transport | null => installed;

export const transportFetch = (input: string, init?: RequestInit): Promise<Response> =>
  installed ? installed.fetch(input, init) : fetch(input, init);
