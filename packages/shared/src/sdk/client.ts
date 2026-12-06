export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
}

export interface HttpTransport {
  request<T>(url: string, options?: HttpRequestOptions): Promise<T>;
}

/**
 * 默认 Fetch 传输器（适用于 Web、Electron、Node.js）
 */
export function createFetchTransport(): HttpTransport {
  return {
    async request<T>(url: string, options: HttpRequestOptions = {}): Promise<T> {
      const res = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers ?? {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (!res.ok) {
        const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
        throw new Error(msg);
      }
      return data as T;
    },
  };
}

/**
 * 跨端统一 SDK（Web / Electron / 微信小程序均可注入各自 Transport 复用全部接口）
 */
export class HustLifeClient {
  private token: string | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly transport: HttpTransport = createFetchTransport()
  ) {}

  setToken(token: string | null) {
    this.token = token;
  }

  private authHeaders(): Record<string, string> {
    return this.token ? { Authorization: `Bearer ${this.token}` } : {};
  }

  get<T>(path: string): Promise<T> {
    return this.transport.request<T>(`${this.baseUrl}${path}`, {
      method: 'GET',
      headers: this.authHeaders(),
    });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.transport.request<T>(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this.authHeaders(),
      body,
    });
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.transport.request<T>(`${this.baseUrl}${path}`, {
      method: 'PUT',
      headers: this.authHeaders(),
      body,
    });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.transport.request<T>(`${this.baseUrl}${path}`, {
      method: 'PATCH',
      headers: this.authHeaders(),
      body,
    });
  }

  delete<T>(path: string): Promise<T> {
    return this.transport.request<T>(`${this.baseUrl}${path}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
  }
}
