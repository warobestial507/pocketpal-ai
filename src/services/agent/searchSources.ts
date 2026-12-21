import type {WebSearchResultItem} from '../talents/types';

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

export function researchTargets(hits: WebSearchResultItem[]): string[] {
  const chosen: string[] = [];
  const domains = new Set<string>();
  for (const hit of hits) {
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
  const urls = Array.from(new Set(hits.map(hit => safeSourceUrl(hit.url)).filter((url): url is string => !!url)));
  if (urls.length === 0) {
    return '';
  }
  const lines = urls.map((url, i) => `${i + 1}. <${url}>${read.has(url) ? ' — página leída' : ' — resultado de búsqueda'}`);
  return '\n\n**Fuentes recuperadas por PocketPal (no equivalen a verificación independiente):**\n' +
    lines.join('\n') +
    (research && read.size === 0 ? '\n\nNo se pudieron leer páginas completas; solo hay fragmentos de búsqueda.' : '');
}
