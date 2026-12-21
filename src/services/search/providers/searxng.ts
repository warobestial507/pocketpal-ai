import type {PageContent, SearchProvider, SearchHit, SearchOptions} from '../types';
import {fetchJson} from './http';

/** The user supplies an instance base URL, not a hosted provider API key. */
export function normalizeSearxngURL(value: string): string {
  const raw = value.trim();
  if (!/^https?:\/\//i.test(raw) || /[\s\\]/.test(raw)) {
    throw new Error('Enter a valid HTTP(S) SearXNG server URL');
  }
  const url = new URL(raw);
  if (!url.hostname || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter a base URL without credentials, query or fragment');
  }
  return url.href.replace(/\/+$/, '').replace(/\/search$/, '');
}

interface SearxngResult {
  title?: unknown;
  url?: unknown;
  content?: unknown;
  publishedDate?: unknown;
}

export class SearxngProvider implements SearchProvider {
  readonly id = 'searxng' as const;

  constructor(private getURL: () => string) {}

  async search(query: string, opts: SearchOptions, signal?: AbortSignal): Promise<SearchHit[]> {
    const base = normalizeSearxngURL(this.getURL());
    const data = await fetchJson<{results?: SearxngResult[]}>(
      `${base}/search?q=${encodeURIComponent(query)}&format=json`,
      {method: 'GET', headers: {Accept: 'application/json'}, signal},
      {timeoutMs: 25000},
    );
    if (!Array.isArray(data?.results)) {
      throw new Error('Unexpected SearXNG response. Enable JSON output in settings.yml.');
    }
    const hits: SearchHit[] = [];
    for (const result of data.results) {
      if (!result || typeof result.url !== 'string' || !/^https?:\/\//i.test(result.url)) {
        continue;
      }
      hits.push({
        title: typeof result.title === 'string' ? result.title : '',
        url: result.url,
        snippet: typeof result.content === 'string' ? result.content : '',
        ...(typeof result.publishedDate === 'string'
          ? {publishedAt: result.publishedDate}
          : {}),
      });
      if (hits.length >= opts.maxResults) {
        break;
      }
    }
    return hits;
  }

  /** Explicitly prevent the default hosted page reader from receiving URLs. */
  async read(): Promise<PageContent> {
    throw new Error('Full-page reading is unavailable with SearXNG. Use web_search for snippets and source links.');
  }
}
