export interface Action {
  action: 'view' | 'http' | 'broadcast';
  label: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  intent?: string;
  extras?: Record<string, string>;
  clear?: boolean;
}

export interface PublishParams {
  topic: string;
  message: string;
  title?: string;
  priority?: number;
  tags?: string[];
  click?: string;
  attach?: string;
  filename?: string;
  icon?: string;
  delay?: string;
  markdown?: boolean;
  actions?: Action[];
}

export interface PollParams {
  topic: string;
  since?: string;
  scheduled?: boolean;
  id?: string;
  message?: string;
  title?: string;
  priority?: string;
  tags?: string;
}

interface NtfyClientConfig {
  baseUrl: string;
  token?: string;
}

export class NtfyClient {
  private baseUrl: string;
  private token?: string;

  constructor(config: NtfyClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.token = config.token;
  }

  private get authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
    return headers;
  }

  private async request(path: string, init?: RequestInit): Promise<Response> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, {
      ...init,
      headers: {
        ...this.authHeaders,
        ...init?.headers,
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => 'no response body');
      throw new Error(`ntfy API error ${response.status}: ${body}`);
    }

    return response;
  }

  async publish(params: PublishParams): Promise<Record<string, unknown>> {
    const body: Record<string, unknown> = {
      topic: params.topic,
      message: params.message,
    };

    if (params.title !== undefined) body.title = params.title;
    if (params.priority !== undefined) body.priority = params.priority;
    if (params.tags !== undefined) body.tags = params.tags;
    if (params.click !== undefined) body.click = params.click;
    if (params.attach !== undefined) body.attach = params.attach;
    if (params.filename !== undefined) body.filename = params.filename;
    if (params.icon !== undefined) body.icon = params.icon;
    if (params.delay !== undefined) body.delay = params.delay;
    if (params.markdown !== undefined) body.markdown = params.markdown;
    if (params.actions !== undefined) body.actions = params.actions;

    const response = await this.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    return response.json() as Promise<Record<string, unknown>>;
  }

  async poll(params: PollParams): Promise<Record<string, unknown>[]> {
    const searchParams = new URLSearchParams({ poll: '1' });

    if (params.since) searchParams.set('since', params.since);
    if (params.scheduled) searchParams.set('scheduled', '1');
    if (params.id) searchParams.set('id', params.id);
    if (params.message) searchParams.set('message', params.message);
    if (params.title) searchParams.set('title', params.title);
    if (params.priority) searchParams.set('priority', params.priority);
    if (params.tags) searchParams.set('tags', params.tags);

    const response = await this.request(
      `/${encodeURIComponent(params.topic)}/json?${searchParams.toString()}`
    );

    const text = await response.text();
    if (!text.trim()) return [];

    return text
      .trim()
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((msg) => msg.event === 'message');
  }

  async health(): Promise<{ healthy: boolean }> {
    const response = await this.request('/v1/health');
    return response.json() as Promise<{ healthy: boolean }>;
  }

  async stats(): Promise<{ messages: number; messages_rate: number }> {
    const response = await this.request('/v1/stats');
    return response.json() as Promise<{ messages: number; messages_rate: number }>;
  }
}
