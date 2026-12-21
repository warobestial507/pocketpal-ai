/** Only an explicit request starts a network lookup before model inference.
 * Normal chat messages (and previous turns) never trigger this path. */
export function explicitToolCommand(text: unknown):
  | {name: 'web_search'; args: {query: string; language?: string; time_range?: string; category?: string}; research?: boolean}
  | {name: 'calculate'; args: {expression: string}}
  | undefined {
  if (typeof text !== 'string') {
    return undefined;
  }
  const input = text.trim();
  const calc = input.match(/^(?:\/calc\s+|calcula\s*:?[ \t]*)([\s\S]+)$/i) ?? (/[+*/%^()]|\s-\s/.test(input) ? [input, input] : null);
  if (calc && /^[\d\s()+*/.%^eE-]{1,160}$/.test(calc[1])) {
    return {name: 'calculate', args: {expression: calc[1].trim()}};
  }
  const research = /^(?:\/research\s+|investiga en (?:internet|la web)(?:\s*:|\s+))/i.test(input);
  const web = input.match(/^(?:\/web\s+|\/research\s+|(?:busca|investiga|consulta) en (?:internet|la web)(?:\s*:\s*|\s+))([\s\S]+)$/i);
  if (!web) {
    return undefined;
  }
  let query = web[1].trim();
  const args: {query: string; language?: string; time_range?: string; category?: string} = {query};
  // Prefixes are opt-in, consumed only before the search text.
  const ranges: Record<string, string> = {hoy: 'day', semana: 'week', mes: 'month', año: 'year'};
  while (true) {
    const option = query.match(/^(es|en|all|hoy|semana|mes|año|noticias)\s+([\s\S]+)$/i);
    if (!option) {
      break;
    }
    const flag = option[1].toLowerCase();
    query = option[2].trim();
    if (ranges[flag]) {
      args.time_range = ranges[flag];
    } else if (flag === 'noticias') {
      args.category = 'news';
    } else {
      args.language = flag;
    }
  }
  if (!query || query.length > 500) {
    return undefined;
  }
  args.query = query;
  return research ? {name: 'web_search', args, research: true} : {name: 'web_search', args};
}
