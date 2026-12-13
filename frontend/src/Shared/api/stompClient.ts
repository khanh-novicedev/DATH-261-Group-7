export interface StompFrame {
  command: string;
  headers: Record<string, string>;
  body: string;
}

export interface StompSubscription {
  unsubscribe: () => void;
}

export interface StompClient {
  connect: () => void;
  disconnect: () => void;
  subscribe: (
    destination: string,
    onMessage: (body: string, frame: StompFrame) => void,
  ) => StompSubscription;
  publish: (destination: string, body: unknown) => void;
  isConnected: () => boolean;
}

function buildFrame(
  command: string,
  headers: Record<string, string> = {},
  body = "",
): string {
  const headerLines = Object.entries(headers).map(([k, v]) => `${k}:${v}`);
  return `${command}\n${headerLines.join("\n")}\n\n${body}\0`;
}

function parseFrames(raw: string): StompFrame[] {
  return raw
    .split("\0")
    .map((chunk) => chunk.replace(/^\r?\n+/, ""))
    .filter((chunk) => chunk.length > 0)
    .map((chunk) => {
      const sepIdx = chunk.indexOf("\n\n");
      const headPart = sepIdx >= 0 ? chunk.slice(0, sepIdx) : chunk;
      const body = sepIdx >= 0 ? chunk.slice(sepIdx + 2) : "";
      const lines = headPart.split(/\r?\n/);
      const command = lines[0]?.trim() ?? "";
      const headers: Record<string, string> = {};
      for (let i = 1; i < lines.length; i += 1) {
        const colonIdx = lines[i].indexOf(":");
        if (colonIdx > 0) {
          headers[lines[i].slice(0, colonIdx)] = lines[i].slice(colonIdx + 1);
        }
      }
      return { command, headers, body };
    });
}

function resolveWsUrl(endpoint: string): string {
  if (/^wss?:\/\//i.test(endpoint)) return endpoint;
  const apiBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const base = new URL(apiBase);
    const protocol = base.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${base.host}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
}

export function createStompClient(
  endpoint = "/ws",
  options?: {
    onConnect?: () => void;
    onDisconnect?: () => void;
    onError?: (message: string) => void;
  },
): StompClient {
  let socket: WebSocket | null = null;
  let connected = false;
  let subCounter = 0;
  let buffer = "";
  const subscriptions = new Map<
    string,
    { destination: string; onMessage: (body: string, frame: StompFrame) => void }
  >();

  const sendRaw = (frame: string) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(frame);
    }
  };

  const subscribe = (
    destination: string,
    onMessage: (body: string, frame: StompFrame) => void,
  ): StompSubscription => {
    const id = `sub-${++subCounter}`;
    subscriptions.set(id, { destination, onMessage });
    if (connected) {
      sendRaw(buildFrame("SUBSCRIBE", { id, destination }));
    }
    return {
      unsubscribe: () => {
        subscriptions.delete(id);
        if (connected) {
          sendRaw(buildFrame("UNSUBSCRIBE", { id }));
        }
      },
    };
  };

  const publish = (destination: string, body: unknown) => {
    if (!connected) return;
    const payload = typeof body === "string" ? body : JSON.stringify(body);
    sendRaw(
      buildFrame(
        "SEND",
        { destination, "content-type": "application/json" },
        payload,
      ),
    );
  };

  const connect = () => {
    if (socket && socket.readyState <= WebSocket.OPEN) return;
    const url = resolveWsUrl(endpoint);
    socket = new WebSocket(url);

    socket.onopen = () => {
      const token = localStorage.getItem("accessToken");
      const headers: Record<string, string> = {
        "accept-version": "1.2,1.1,1.0",
        "heart-beat": "0,0",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      sendRaw(buildFrame("CONNECT", headers));
    };

    socket.onmessage = (event) => {
      buffer += String(event.data ?? "");
      if (!buffer.includes("\0")) return;
      const lastNull = buffer.lastIndexOf("\0");
      const complete = buffer.slice(0, lastNull + 1);
      buffer = buffer.slice(lastNull + 1);

      for (const frame of parseFrames(complete)) {
        if (frame.command === "CONNECTED") {
          connected = true;
          for (const [id, sub] of subscriptions.entries()) {
            sendRaw(
              buildFrame("SUBSCRIBE", { id, destination: sub.destination }),
            );
          }
          options?.onConnect?.();
        } else if (frame.command === "MESSAGE") {
          const subId = frame.headers.subscription;
          const sub = subId ? subscriptions.get(subId) : undefined;
          sub?.onMessage(frame.body, frame);
        } else if (frame.command === "ERROR") {
          options?.onError?.(frame.headers.message || frame.body || "STOMP error");
        }
      }
    };

    socket.onclose = () => {
      const wasConnected = connected;
      connected = false;
      socket = null;
      if (wasConnected) {
        options?.onDisconnect?.();
      }
    };

    socket.onerror = () => {
      options?.onError?.("WebSocket connection error");
    };
  };

  const disconnect = () => {
    if (connected) {
      sendRaw(buildFrame("DISCONNECT"));
    }
    connected = false;
    socket?.close();
    socket = null;
    subscriptions.clear();
  };

  return {
    connect,
    disconnect,
    subscribe,
    publish,
    isConnected: () => connected,
  };
}
