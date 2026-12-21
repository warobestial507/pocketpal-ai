import type {WebSearchResultItem} from '../talents/types';
import {researchTerms, relevance, isVersionQuery} from '../search/researchFocus';

/** Only source URLs returned by the actual tool enter the source footer. */
export function safeSourceUrl(value: string): string | undefined {
  if (value.length > 2048 || /[\s<>"'\\\x00-\x1f\x7f]/.test(value)) {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
      return undefined;
    }
    return value;
  } catch {
    return undefined;
  }
}

export function researchTargets(hits: WebSearchResultItem[], query = ''): string[] {
  const chosen: string[] = [];
  const domains = new Set<string>();
  const terms = researchTerms(query);
  const score = (hit: WebSearchResultItem) => {
    const url = safeSourceUrl(hit.url);
    if (!url) return -100;
    const parsed = new URL(url);
    const base = relevance(hit.title, terms) * 3 + relevance(hit.snippet, terms);
    // Specific release/download pages are usually more useful than landing pages.
    // This is a ranking preference, not an assertion of official ownership.
    const version = isVersionQuery(query);
    const path = parsed.pathname.toLowerCase();
    const specific = /(?:download|release|changelog|announc|version|descarga)/.test(path)
      ? (path.split('/').filter(Boolean).length >= 2 ? 3 : 1) : 0;
    const evidence = /\b\d+\.\d+(?:\.\d+)?\b/.test(hit.title + ' ' + hit.snippet) ? 2 : 0;
    return base + (version ? specific + evidence : 0);
  };
  const ranked = [...hits].sort((a, b) => score(b) - score(a));
  for (const hit of ranked) {
    const url = safeSourceUrl(hit.url);
    if (!url) {
      continue;
    }
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (!domains.has(host)) {
      chosen.push(url);
      domains.add(host);
    }
    if (chosen.length === 2) {
      break;
    }
  }
  return chosen;
}

export function sourceFooter(
  hits: WebSearchResultItem[],
  read: ReadonlySet<string>,
  research: boolean,
): string {
  const unique = new Map<string, string>();
  for (const hit of hits) {
    const url = safeSourceUrl(hit.url);
    if (!url) continue;
    const parsed = new URL(url);
    const key = parsed.protocol + '//' + parsed.host.replace(/^www\./, '') + parsed.pathname.replace(/\/$/, '') + parsed.search;
    if (!unique.has(key) || read.has(url)) unique.set(key, url);
  }
  const urls = [...unique.values()];
  if (urls.length === 0) {
    return '';
  }
  const lines = urls.map((url, i) => `${i + 1}. <${url}>${read.has(url) ? ' — página leída (extractos)' : ' — resultado de búsqueda'}`);
  return '\n\n**Fuentes recuperadas por PocketPal (no equivalen a verificación independiente):**\n' +
    lines.join('\n') +
    (research && read.size === 0 ? '\n\nNo se pudieron recuperar páginas; solo hay fragmentos de búsqueda.' : '');
}

/** Direct retrieval output: no model inference and no links invented by the model. */
export function sourcesOnlyAnswer(hits: WebSearchResultItem[]): string {
  // Remove markdown control characters and neutralize markup from remote strings.
  const plain = (text: string) => text.replace(/[<>]/g, '').replace(/[\[\]()*_`#!~]/g, '').replace(/https?:\/\//gi, '').replace(/\s+/g, ' ').trim();
  const rows = hits.flatMap(hit => {
    const url = safeSourceUrl(hit.url);
    if (!url) return [];
    const date = hit.publishedAt && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(hit.publishedAt)
      ? ' — fecha reportada: ' + hit.publishedAt.slice(0, 10) : '';
    return [`**${plain(hit.title) || new URL(url).hostname}**${date}\n${plain(hit.snippet)}\n<${url}>`];
  });
  return rows.length
    ? '**Resultados recuperados (sin síntesis del modelo ni verificación independiente)**\n\n' + rows.join('\n\n')
    : 'No hay resultados utilizables.';
}
