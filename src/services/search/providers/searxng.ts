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
    const filters = [
      opts.timeRange ? `time_range=${encodeURIComponent(opts.timeRange)}` : '',
      opts.language ? `language=${encodeURIComponent(opts.language)}` : '',
      opts.category ? `categories=${encodeURIComponent(opts.category)}` : '',
    ].filter(Boolean);
    const suffix = filters.length ? `&${filters.join('&')}` : '';
    const data = await fetchJson<{results?: SearxngResult[]}>(
      `${base}/search?q=${encodeURIComponent(query)}&format=json${suffix}`,
      {method: 'GET', headers: {Accept: 'application/json'}, signal},
      {timeoutMs: 25000},
    );
    if (!Array.isArray(data?.results)) {
      throw new Error('Unexpected SearXNG response. Enable JSON output in settings.yml.');
    }
    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    for (const result of data.results) {
      if (!result || typeof result.url !== 'string' || !/^https?:\/\//i.test(result.url)) {
        continue;
      }
      let canonical: string;
      try {
        const url = new URL(result.url);
        if (url.username || url.password) {
          continue;
        }
        url.hash = '';
        // Keep the original source URL in the response. Normalize only
        // the comparison key so the same page is not counted twice.
        for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid']) {
          url.searchParams.delete(name);
        }
        canonical = url.href;
      } catch {
        continue;
      }
      if (seen.has(canonical)) {
        continue;
      }
      seen.add(canonical);
      hits.push({
        title: typeof result.title === 'string' ? result.title : '',
        url: result.url,
        snippet: typeof result.content === 'string' ? result.content : '',
        ...(typeof result.publishedDate === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(result.publishedDate)
          ? {publishedAt: result.publishedDate}
          : {}),
      });
      if (hits.length >= opts.maxResults) {
        break;
      }
    }
    return hits;
  }

  /** Same configured origin; never fall back to any externally hosted reader. */
  async read(url: string, signal?: AbortSignal): Promise<PageContent> {
    const base = normalizeSearxngURL(this.getURL());
    const data = await fetchJson<Partial<PageContent>>(
      `${base}/read`,
      {method: 'POST', headers: {Accept: 'application/json', 'Content-Type': 'application/json'}, body: JSON.stringify({url}), signal},
      {timeoutMs: 35000},
    );
    if (typeof data?.text !== 'string' || !data.text.trim()) {
      throw new Error('No readable content returned by the local reader');
    }
    return {url, text: data.text.slice(0, 60000), title: typeof data.title === 'string' ? data.title.slice(0, 300) : undefined};
  }
}
