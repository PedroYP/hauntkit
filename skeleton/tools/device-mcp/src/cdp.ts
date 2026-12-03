/**
 * Minimal Chrome DevTools Protocol client over the global WebSocket (Node 22+).
 * Every call has a time limit, so a frozen tab cannot hang the agent.
 */

export interface CdpTab {
  id: string;
  type: string;
  url: string;
  title?: string;
  webSocketDebuggerUrl?: string;
}

/**
 * Chooses the tab to talk to: a page whose URL contains the filter, preferring
 * one that reports itself visible. Pure, so the rule is testable.
 */
export function pickTab(
  tabs: readonly CdpTab[],
  filter: string,
  visibility: ReadonlyMap<string, string> = new Map(),
): CdpTab | undefined {
  const matching = tabs.filter(
    (t) => t.type === 'page' && t.url.includes(filter) && t.webSocketDebuggerUrl,
  );
  return matching.find((t) => visibility.get(t.id) === 'visible') ?? matching[0];
}

export async function listTabs(port: number, timeoutMs = 5000): Promise<CdpTab[]> {
  const res = await fetch(`http://127.0.0.1:${port}/json`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  return (await res.json()) as CdpTab[];
}

interface Pending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class CdpSession {
  private ws: WebSocket | undefined;
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();

  static async connect(url: string, timeoutMs = 5000): Promise<CdpSession> {
    const session = new CdpSession();
    await session.open(url, timeoutMs);
    return session;
  }

  private open(url: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`CDP connection timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('CDP connection failed'));
      };
      ws.onmessage = (event: MessageEvent) => this.onMessage(String(event.data));
      ws.onclose = () => {
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error('CDP connection closed'));
        }
        this.pending.clear();
      };
      this.ws = ws;
    });
  }

  private onMessage(raw: string): void {
    const msg = JSON.parse(raw) as {
      id?: number;
      result?: Record<string, unknown>;
      error?: { message: string };
    };
    if (msg.id === undefined) return;
    const p = this.pending.get(msg.id);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message));
    else p.resolve(msg.result ?? {});
  }

  send(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 10_000,
  ): Promise<Record<string, unknown>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN)
      return Promise.reject(new Error('CDP session is not open'));
    this.nextId += 1;
    const id = this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Evaluates an expression; returns its JSON value or throws the page's exception text. */
  async evaluate(
    expression: string,
    options: { userGesture?: boolean; timeoutMs?: number } = {},
  ): Promise<unknown> {
    const r = (await this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: options.userGesture ?? false,
      },
      options.timeoutMs ?? 10_000,
    )) as {
      result?: { value?: unknown };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    };
    if (r.exceptionDetails) {
      throw new Error(
        r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? 'evaluation failed',
      );
    }
    return r.result?.value;
  }

  close(): void {
    this.ws?.close();
    this.ws = undefined;
  }

  isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

/** Connects to the matching tab, preferring the visible one. */
export async function connectToPage(
  port: number,
  filter: string,
  timeoutMs = 5000,
): Promise<{ session: CdpSession; tab: CdpTab }> {
  const tabs = (await listTabs(port, timeoutMs)).filter(
    (t) => t.type === 'page' && t.url.includes(filter),
  );
  if (tabs.length === 0)
    throw new Error(`No open tab matches "${filter}". Open the app first (open_url).`);
  const visibility = new Map<string, string>();
  if (tabs.length > 1) {
    for (const t of tabs) {
      if (!t.webSocketDebuggerUrl) continue;
      try {
        const s = await CdpSession.connect(t.webSocketDebuggerUrl, timeoutMs);
        visibility.set(
          t.id,
          String(await s.evaluate('document.visibilityState', { timeoutMs: 2000 })),
        );
        s.close();
      } catch {
        // a frozen background tab is simply not chosen
      }
    }
  }
  const tab = pickTab(tabs, filter, visibility);
  if (!tab?.webSocketDebuggerUrl) throw new Error(`No debuggable tab matches "${filter}".`);
  return { session: await CdpSession.connect(tab.webSocketDebuggerUrl, timeoutMs), tab };
}
