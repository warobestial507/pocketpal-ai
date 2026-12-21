import {normalizeSearxngURL, SearxngProvider} from '../searxng';

describe('SearXNG', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('normalizes the configured instance and rejects credentials', () => {
    expect(normalizeSearxngURL('http://192.168.1.100:8080/')).toBe(
      'http://192.168.1.100:8080',
    );
    expect(normalizeSearxngURL('https://example.com/meta/search')).toBe(
      'https://example.com/meta',
    );
    expect(() => normalizeSearxngURL('https://user:pass@example.com')).toThrow();
    expect(() => normalizeSearxngURL('file:///tmp/foo')).toThrow();
  });

  it('sends encoded JSON search directly and limits usable results', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({
        results: [
          {url: 'javascript:alert(1)'},
          {title: 'One', url: 'https://example.com/1', content: 'Text', publishedDate: '2026-12-20'},
          {title: 'Two', url: 'https://example.com/2', content: 'Other'},
        ],
      }),
    });
    const provider = new SearxngProvider(() => 'http://192.168.1.100:8080');
    expect(await provider.search('qué & cómo', {maxResults: 1})).toEqual([
      {title: 'One', url: 'https://example.com/1', snippet: 'Text', publishedAt: '2026-12-20'},
    ]);
    expect(global.fetch).toHaveBeenCalledWith(
      'http://192.168.1.100:8080/search?q=qu%C3%A9%20%26%20c%C3%B3mo&format=json',
      expect.objectContaining({method: 'GET', headers: {Accept: 'application/json'}}),
    );
  });

  it('does not use a hosted page reader', async () => {
    await expect(new SearxngProvider(() => '').read()).rejects.toThrow('Full-page reading');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
