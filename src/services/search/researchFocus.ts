import {budgetPage} from './searchBudget';
import type {PageContent} from './types';

const STOP = new Set('de del la el los las un una y o en a por para con que es se al the of in on and for is latest última ultimo último versión version oficial official'.split(' '));
export function researchTerms(query: string): string[] {
  return [...new Set(query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .match(/[a-z0-9]{2,}/g)?.filter(word => !STOP.has(word)) ?? [])].slice(0, 16);
}

export function relevance(text: string, terms: string[]): number {
  const words = new Set(text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]{2,}/g) ?? []);
  return terms.reduce((score, term) => score + Number(words.has(term)), 0);
}

/** Keep original extractive passages, never synthesize evidence. */
export function focusResearchPage(page: PageContent, query: string): PageContent {
  const plain = budgetPage(page, 12500);
  const terms = researchTerms(query);
  const passages: string[] = [];
  let current = '';
  for (const word of plain.text.split(' ')) {
    if (current.length + word.length > 420 && current) {
      passages.push(current);
      current = '';
    }
    current += (current ? ' ' : '') + word;
  }
  if (current) passages.push(current);
  const ranked = passages.map((text, index) => ({
    index, text, score: relevance(text, terms) * 3 +
      (index > 0 ? relevance(passages[index - 1], terms) : 0) +
      (index + 1 < passages.length ? relevance(passages[index + 1], terms) : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen: typeof ranked = [];
  let used = 0;
  for (const item of ranked) {
    if (used + item.text.length + 5 > 2100) continue;
    chosen.push(item);
    used += item.text.length + 5;
    if (used >= 1800) break;
  }
  return budgetPage({...plain, text: chosen.sort((a,b) => a.index - b.index).map(x => x.text).join(' … ')}, 550);
}
