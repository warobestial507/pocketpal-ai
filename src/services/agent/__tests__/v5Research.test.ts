import {focusResearchPage} from '../../search/researchFocus';
import {researchTargets, sourceFooter} from '../searchSources';
import {repeatedSuffixStart} from '../loopDetector';
import {explicitToolCommand} from '../explicitToolCommand';

describe('V5 research and loop guard', () => {
  it('selects relevant passages beyond the first 4,800 characters', () => {
    const boilerplate = 'Navigation and unrelated products. '.repeat(220);
    const page = {url: 'https://example.com', text: boilerplate + 'Proxmox VE 9.3 ISO installer is available.'};
    const focused = focusResearchPage(page, 'Proxmox VE última versión oficial');
    expect(focused.text).toContain('Proxmox VE 9.3 ISO installer');
    expect(focused.text.length).toBeLessThanOrEqual(2201);
  });
  it('prioritizes relevant distinct hosts and deduplicates source variants', () => {
    const hits = [
      {url: 'https://example.org/', title: 'Unrelated', snippet: 'Other'},
      {url: 'https://www.proxmox.com/downloads/', title: 'Proxmox VE', snippet: 'ISO'},
      {url: 'https://proxmox.com/downloads', title: 'Proxmox VE', snippet: 'ISO'},
      {url: 'https://wiki.example.net/', title: 'Proxmox', snippet: 'Guide'},
    ];
    expect(researchTargets(hits, 'Proxmox VE')).toEqual([hits[1].url, hits[3].url]);
    expect(sourceFooter(hits, new Set([hits[2].url]), true)).toContain(hits[2].url);
    expect(sourceFooter(hits, new Set([hits[2].url]), true)).not.toContain(hits[1].url);
  });
  it('detects repeated prose, but not normal text, code or two repeats', () => {
    const phrase = 'The same long sentence is repeated over and over with no useful information. ';
    expect(repeatedSuffixStart(phrase.repeat(4))).toBeDefined();
    expect(repeatedSuffixStart(phrase.repeat(2))).toBeUndefined();
    expect(repeatedSuffixStart('Normal text about different topics.')).toBeUndefined();
    expect(repeatedSuffixStart('```\n' + phrase.repeat(4))).toBeUndefined();
  });
  it('recognizes explicit natural research without sending normal chat', () => {
    expect(explicitToolCommand('Investiga en internet: Proxmox')).toEqual({
      name: 'web_search', args: {query: 'Proxmox'}, research: true,
    });
    expect(explicitToolCommand('Qué es Proxmox')).toBeUndefined();
  });
});
