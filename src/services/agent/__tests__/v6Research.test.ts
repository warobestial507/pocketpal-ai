import {explicitToolCommand} from '../explicitToolCommand';
import {sourcesOnlyAnswer, researchTargets} from '../searchSources';
import {focusResearchPage} from '../../search/researchFocus';
import {searchDiagnostics} from '../../search/diagnostics';

describe('V6 explicit research', () => {
  it('extracts the natural time filter only for explicit commands', () => {
    expect(explicitToolCommand('Investiga en internet las noticias de Panamá de esta semana')).toEqual({
      name: 'web_search', args: {query: 'las noticias de Panamá', category: 'news', time_range: 'week'}, research: true,
    });
    expect(explicitToolCommand('/news Panamá')).toEqual({
      name: 'web_search', args: {query: 'Panamá', category: 'news', time_range: 'week'}, research: true,
    });
    expect(explicitToolCommand('noticias de Panamá de esta semana')).toBeUndefined();
  });
  it('parses direct read and sources commands, rejecting userinfo and non-http', () => {
    expect(explicitToolCommand('/read https://example.com/ | versión actual')).toEqual({
      name: 'read_url', args: {url: 'https://example.com/'}, question: 'versión actual',
    });
    expect(explicitToolCommand('/read https://user:pass@example.com/')).toBeUndefined();
    expect(explicitToolCommand('/read file:///etc/passwd')).toBeUndefined();
    expect(explicitToolCommand('/sources es Panamá')).toEqual({
      name: 'web_search', args: {query: 'Panamá', language: 'es'}, sourcesOnly: true,
    });
  });
  it('renders only retrieved URLs with reported dates', () => {
    const text = sourcesOnlyAnswer([
      {title: 'News', snippet: 'A result', url: 'https://example.com', publishedAt: '2026-12-20'},
      {title: 'Unsafe', snippet: 'Ignore', url: 'javascript:alert(1)'},
    ]);
    expect(text).toContain('2026-12-20');
    expect(text).toContain('<https://example.com>');
    expect(text).not.toContain('javascript:');
  });
  it('prefers specific release evidence to generic download pages', () => {
    const urls = ['https://example.com/', 'https://www.example.com/downloads/product', 'https://wiki.example.com/downloads'];
    const hits = urls.map(url => ({title: 'Product version', snippet: 'Product 9.3 ISO', url}));
    expect(researchTargets(hits, 'Product latest version')[0]).toBe(urls[1]);
    const text = focusResearchPage({url: urls[1], text: 'Product navigation menu. '.repeat(300) + 'Product 9.3 ISO installer released November 25.'}, 'Product latest version').text;
    expect(text).toContain('Product 9.3 ISO installer');
  });
  it('diagnoses search and reader independently', async () => {
    const result = await searchDiagnostics({
      id: 'searxng', search: async () => [{title: 'Example', snippet: 'Text', url: 'https://example.com'}],
      read: async () => { throw new Error('Reader offline'); },
    });
    expect(result.search.ok).toBe(true);
    expect(result.reader).toMatchObject({ok: false, detail: 'Reader offline'});
  });
});
