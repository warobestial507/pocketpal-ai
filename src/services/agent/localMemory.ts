export interface NoteStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
const KEY = 'pocketpal.localNotes.v7';
type Note = {id: number; text: string};
export function isMemoryCommand(text: unknown): text is string {
  return typeof text === 'string' && /^\/(remember|memory|forget)(?:\s|$)/i.test(text.trim());
}

/** Deliberately explicit; never inject notes automatically into a model prompt. */
export async function localMemoryCommand(input: string, store: NoteStorage): Promise<string> {
  const [command, ...parts] = input.trim().split(/\s+/);
  const value = parts.join(' ');
  const raw = await store.getItem(KEY);
  const data: {next: number; notes: Note[]} = raw ? JSON.parse(raw) : {next: 1, notes: []};
  switch (command.toLowerCase()) {
    case '/remember':
      if (!value || value.length > 500) return 'Uso: /remember texto (máximo 500 caracteres, no guardes secretos).';
      if (data.notes.length >= 40) return 'Memoria llena (40 notas). Usa /forget ID.';
      data.notes.push({id: data.next++, text: value});
      await store.setItem(KEY, JSON.stringify(data));
      return 'Nota local guardada. Usa /memory para verla. No se añade automáticamente al modelo.';
    case '/memory':
      return data.notes.length
        ? 'Notas locales (también visibles en el historial de este chat):\n\n' + data.notes.map(n => n.id + '. ' + n.text).join('\n\n')
        : 'No hay notas guardadas. Usa /remember texto.';
    case '/forget':
      if (!/^\d+$/.test(value)) return 'Uso: /forget ID. El historial del chat no se elimina.';
      if (!data.notes.some(n => n.id === Number(value))) return 'No existe esa nota.';
      data.notes = data.notes.filter(n => n.id !== Number(value));
      await store.setItem(KEY, JSON.stringify(data));
      return 'Nota eliminada de memoria. El historial del chat se conserva.';
    default:
      return 'Comando desconocido.';
  }
}
