import * as RNFS from '@dr.pogodin/react-native-fs';
import {pick, types, errorCodes, isErrorWithCode} from '@react-native-documents/picker';

const MAX_BYTES = 65536;
const MAX_CHARS = 6000;

export async function pickTextDocument(): Promise<string | undefined> {
  try {
    const [file] = await pick({type: [types.allFiles], allowMultiSelection: false});
    if (!file) return undefined;
    if (!/\.(txt|md|csv|json|log|yaml|yml)$/i.test(file.name ?? '')) {
      throw new Error('Formatos: TXT, MD, CSV, JSON, LOG, YAML. No PDF ni imágenes.');
    }
    // Refuse unknown sizes rather than reading a potentially huge file.
    if (typeof file.size !== 'number' || file.size < 1 || file.size > MAX_BYTES) {
      throw new Error('El archivo debe tener un tamaño conocido de hasta 64 KiB.');
    }
    const raw = await RNFS.read(file.uri, MAX_BYTES, 0, 'utf8');
    if (raw.includes('\u0000') || raw.includes('\uFFFD')) throw new Error('El documento debe ser texto UTF-8.');
    const name = (file.name ?? 'documento').replace(/[\r\n]/g, ' ');
    return 'Documento local: ' + name + '\n' + (raw.length > MAX_CHARS ? '(Vista parcial: primeros 6000 caracteres)\n' : '') + '\n' + raw.slice(0, MAX_CHARS);
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return undefined;
    throw e;
  }
}
