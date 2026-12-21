/** Only an explicit request starts a network lookup before model inference.
 * Normal chat messages (and previous turns) never trigger this path. */
export function explicitToolCommand(text: unknown):
  | {name: 'web_search'; args: {query: string; language?: string; time_range?: string; category?: string}; research?: boolean; sourcesOnly?: boolean}
  | {name: 'read_url'; args: {url: string}; question?: string}
  | {name: 'calculate'; args: {expression: string}}
  | undefined {
  if (typeof text !== 'string') {
    return undefined;
  }
  const input = text.trim();
  // A URL is fetched only when explicitly requested; ordinary pasted URLs stay ordinary chat.
  const read = input.match(/^(?:\/read|lee(?: la p[áa]gina)?)\s+(https?:\/\/[^\s<>]+)(?:\s+\|\s+([\s\S]+))?$/i);
  if (read) {
    try {
      const url = new URL(read[1]);
      if (!url.hostname || url.username || url.password || read[1].length > 2048) return undefined;
      const question = read[2]?.trim();
      return {name: 'read_url', args: {url: read[1]}, ...(question ? {question: question.slice(0, 500)} : {})};
    } catch { return undefined; }
  }
  const calc = input.match(/^(?:\/calc\s+|calcula\s*:?[ \t]*)([\s\S]+)$/i) ?? (/[+*/%^()]|\s-\s/.test(input) ? [input, input] : null);
  if (calc && /^[\d\s()+*/.%^eE-]{1,160}$/.test(calc[1])) {
    return {name: 'calculate', args: {expression: calc[1].trim()}};
  }
  const sourcesOnly = /^\/sources\s+/i.test(input);
  const news = /^\/news\s+/i.test(input);
  const research = /^(?:\/research\s+|investiga en (?:internet|la web)(?:\s*:|\s+))/i.test(input);
  const web = input.match(/^(?:\/web\s+|\/research\s+|\/sources\s+|\/news\s+|(?:busca|investiga|consulta) en (?:internet|la web)(?:\s*:\s*|\s+))([\s\S]+)$/i);
  if (!web) {
    return undefined;
  }
  let query = web[1].trim();
  const args: {query: string; language?: string; time_range?: string; category?: string} = {query};
  // Explicit shortcut and natural time qualifiers; do not change ordinary chats.
  if (news || /\bnoticias\b/i.test(query)) args.category = 'news';
  const datePhrase = query.match(/(?:\s+(?:de |durante )?(?:esta|este) (semana|mes|año)|\s+(hoy))$/i);
  if (datePhrase) {
    args.time_range = ({semana: 'week', mes: 'month', año: 'year', hoy: 'day'} as Record<string,string>)[(datePhrase[1] || datePhrase[2]).toLowerCase()];
    query = query.slice(0, datePhrase.index).trim();
  }
  if (news && !args.time_range) args.time_range = 'week';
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
  return {name: 'web_search', args, ...(research || news ? {research: true} : {}), ...(sourcesOnly ? {sourcesOnly: true} : {})};
}
