import type {SearchProvider} from './types';

type Probe = {ok: boolean; ms: number; detail: string};
async function probe(run: () => Promise<string>): Promise<Probe> {
  const start = Date.now();
  try { const detail = await run(); return {ok: true, ms: Date.now() - start, detail}; }
  catch (error) { return {ok: false, ms: Date.now() - start, detail: error instanceof Error ? error.message : String(error)}; }
}

/** Only invoked by a user tapping the settings button. No chat or credentials are sent. */
export async function searchDiagnostics(provider: SearchProvider) {
  const search = probe(async () => {
    const hits = await provider.search('SearXNG', {maxResults: 1});
    if (!hits.length) throw new Error('No results returned');
    return 'JSON OK';
  });
  const reader = probe(async () => {
    if (!provider.read) throw new Error('Reader unavailable');
    const page = await provider.read('https://example.com/');
    if (!page.text.trim()) throw new Error('Empty page');
    return 'Reader OK';
  });
  const [searchResult, readerResult] = await Promise.all([search, reader]);
  return {search: searchResult, reader: readerResult};
}
