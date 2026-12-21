import type {SearchHit, SearchOptions, SearchProvider} from './types';

export function sourceKey(value: string): string | undefined {
  if (value.length > 2048 || /[\s<>"'\\\x00-\x1f\x7f]/.test(value)) return undefined;
  try {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) return undefined;
    const params = new URLSearchParams(u.search);
    const tracking: string[] = [];
    params.forEach((_v, k) => { if (/^(utm_.*|fbclid|gclid|msclkid)$/i.test(k)) tracking.push(k); });
    tracking.forEach(k => params.delete(k));
    const q = params.toString();
    return u.protocol + '//' + u.host.replace(/^www\./i, '') + u.pathname.replace(/\/$/, '') + (q ? '?' + q : '');
  } catch { return undefined; }
}

export function uniqueHits<T extends SearchHit>(hits: T[]): T[] {
  const map = new Map<string, T>();
  for (const hit of hits) {
    const key = sourceKey(hit.url);
    if (!key) continue;
    const old = map.get(key);
    if (!old || hit.snippet.length > old.snippet.length) map.set(key, hit);
  }
  return [...map.values()];
}

/** Explicit requests only. Retain time and language filters; cap total requests.
 * Never fall back to another provider or silently widen the requested date range. */
export async function adaptiveSearch(provider: SearchProvider, query: string, options: SearchOptions, signal?: AbortSignal) {
  const attempts: {query: string; options: SearchOptions; note?: string}[] = [{query, options}];
  if (options.category === 'news') {
    const general: SearchOptions = {...options, category: 'general'};
    const suffix = options.language === 'en' ? 'latest news' : 'noticias actualidad';
    attempts.push({query: (query + ' ' + suffix).slice(0, 500), options: general, note: 'Se consultó también la categoría general, conservando fecha e idioma.'});
    attempts.push({query, options: general, note: 'Se probó la consulta original en la categoría general.'});
  } else if (options.timeRange) {
    attempts.push({query: (query + (options.language === 'en' ? ' latest' : ' actualidad')).slice(0, 500), options, note: 'Se probó una consulta alternativa con el mismo filtro temporal.'});
  }
  let hits: SearchHit[] = [];
  const notes: string[] = [];
  const target = Math.min(options.maxResults, 3);
  for (const attempt of attempts) {
    if (signal?.aborted) throw new Error('cancelled');
    if (hits.length >= target) break;
    if (attempt.note) notes.push(attempt.note);
    try {
      const result = await provider.search(attempt.query, attempt.options, signal);
      hits = uniqueHits([...hits, ...result]);
    } catch (e) {
      if (!attempt.note || signal?.aborted) throw e;
      notes.push('Una búsqueda alternativa falló.');
    }
  }
  if (signal?.aborted) throw new Error('cancelled');
  return {hits, note: notes.join(' ')};
}
