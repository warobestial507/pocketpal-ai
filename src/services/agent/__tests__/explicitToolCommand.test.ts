import {explicitToolCommand} from '../explicitToolCommand';

describe('explicit tool commands', () => {
  it('parses search filters before the query', () => {
    expect(explicitToolCommand('/web es semana noticias Proxmox')).toEqual({
      name: 'web_search',
      args: {query: 'Proxmox', language: 'es', time_range: 'week', category: 'news'},
    });
  });
  it('only sends explicit user queries, never ordinary conversation', () => {
    expect(explicitToolCommand('Mi contraseña es privada')).toBeUndefined();
    expect(explicitToolCommand('Explica qué significa /web')).toBeUndefined();
    expect(explicitToolCommand([{type: 'text', text: '/web secreto'}])).toBeUndefined();
    expect(explicitToolCommand('Busca en internet: Proxmox')).toEqual({
      name: 'web_search', args: {query: 'Proxmox'},
    });
  });
  it('accepts bounded arithmetic but not code', () => {
    expect(explicitToolCommand('/calc 16 - 6 - 5')).toEqual({
      name: 'calculate', args: {expression: '16 - 6 - 5'},
    });
    expect(explicitToolCommand('/calc constructor.constructor("x")')).toBeUndefined();
  });
});
