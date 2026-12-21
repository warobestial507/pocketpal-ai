import type {WebSearchResultItem} from '../talents/types';
import {researchTerms, relevance} from '../search/researchFocus';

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
  const ranked = [...hits].sort((a, b) => relevance(b.title + " " + b.snippet, terms) - relevance(a.title + " " + a.snippet, terms));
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
