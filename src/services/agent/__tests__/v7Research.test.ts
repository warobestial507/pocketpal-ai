import {adaptiveSearch, uniqueHits} from '../../search/adaptiveSearch';
import {localMemoryCommand} from '../localMemory';
import {exportHtml} from '../../../utils/exportHtml';
import type {SearchProvider} from '../../search/types';

const hit = (url: string, snippet = 'Texto') => ({url, title: 'Fuente', snippet});

describe('V7 bounded research and local workspace', () => {
  it('recovers sparse news without relaxing language or date filters', async () => {
    const search = jest.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([hit('https://example.org/a')])
      .mockResolvedValueOnce([hit('https://www.example.org/a/?utm_source=x'), hit('https://example.net/b')]);
    const provider: SearchProvider = {id: 'searxng', search};
    const result = await adaptiveSearch(provider, 'Panamá', {maxResults: 5, timeRange: 'week', language: 'es', category: 'news'});
    expect(result.hits).toHaveLength(2);
    expect(search).toHaveBeenCalledTimes(3);
    for (const call of search.mock.calls) {
      expect(call[1]).toMatchObject({timeRange: 'week', language: 'es'});
    }
    expect(result.note).toContain('categoría general');
  });
  it('does not retry an adequate result or hide the initial transport failure', async () => {
    const search = jest.fn().mockResolvedValueOnce([hit('https://a.example'), hit('https://b.example'), hit('https://c.example')]);
    const provider: SearchProvider = {id: 'searxng', search};
    await adaptiveSearch(provider, 'Panamá', {maxResults: 5, category: 'news'});
    expect(search).toHaveBeenCalledTimes(1);
    search.mockRejectedValueOnce(new Error('offline'));
    await expect(adaptiveSearch(provider, 'Panamá', {maxResults: 5, category: 'news'})).rejects.toThrow('offline');
  });
  it('rejects unsafe URLs and retains the richer duplicate', () => {
    expect(uniqueHits([hit('https://example.org/a'), hit('https://www.example.org/a/?utm_source=x', 'Texto más completo'), hit('javascript:alert(1)')])).toEqual([hit('https://www.example.org/a/?utm_source=x', 'Texto más completo')]);
  });
  it('stores and forgets notes without a model', async () => {
    let data: string | null = null;
    const store = {getItem: async () => data, setItem: async (_: string, value: string) => {data = value;}};
    await localMemoryCommand('/remember Proxmox CT109', store);
    expect(await localMemoryCommand('/memory', store)).toContain('1. Proxmox CT109');
    await localMemoryCommand('/forget 1', store);
    expect(await localMemoryCommand('/memory', store)).not.toContain('Proxmox');
  });
  it('escapes HTML and makes only HTTP links active', () => {
    const html = exportHtml('## Title\n**Strong** [site](https://example.org)\n<script>alert(1)</script>\n[x](javascript:alert(1))');
    expect(html).toContain('<h2>Title</h2>');
    expect(html).toContain('<strong>Strong</strong>');
    expect(html).toContain('href="https://example.org"');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('href="javascript:');
  });
});
