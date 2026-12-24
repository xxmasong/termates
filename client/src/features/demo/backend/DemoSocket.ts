import { SOCKET_STATE, type SocketLike, type SocketMessageEvent } from '@/lib/transport';

type Listener = (event: SocketMessageEvent) => void;

/**
 * Stands in for the browser WebSocket: frames the client sends go to
 * `onSend`, frames the backend pushes arrive as 'message' events. Delivery is
 * always asynchronous, like a real socket.
 */
export class DemoSocket implements SocketLike {
  readyState: number = SOCKET_STATE.CONNECTING;

  readonly attached = new Set<string>();

  private listeners = new Map<string, Set<Listener>>();

  constructor(
    private readonly onSend: (socket: DemoSocket, data: string) => void,
    private readonly onClose: (socket: DemoSocket) => void,
  ) {
    queueMicrotask(() => {
      if (this.readyState !== SOCKET_STATE.CONNECTING) return;
      this.readyState = SOCKET_STATE.OPEN;
      this.dispatch('open', { data: '' });
    });
  }

  addEventListener(type: 'open' | 'error' | 'close', listener: () => void): void;
  addEventListener(type: 'message', listener: (event: SocketMessageEvent) => void): void;
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  send(data: string): void {
    if (this.readyState !== SOCKET_STATE.OPEN) return;
    this.onSend(this, data);
  }

  close(): void {
    if (this.readyState === SOCKET_STATE.CLOSED) return;
    this.readyState = SOCKET_STATE.CLOSED;
    this.attached.clear();
    this.onClose(this);
    queueMicrotask(() => this.dispatch('close', { data: '' }));
  }

  /** Push one server frame to the client. */
  deliver(message: unknown): void {
    if (this.readyState !== SOCKET_STATE.OPEN) return;
    const data = JSON.stringify(message);
    queueMicrotask(() => {
      if (this.readyState === SOCKET_STATE.OPEN) this.dispatch('message', { data });
    });
  }

  private dispatch(type: string, event: SocketMessageEvent): void {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}
