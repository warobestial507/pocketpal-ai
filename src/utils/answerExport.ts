import {Alert, Platform} from 'react-native';
import Share from 'react-native-share';
import * as RNFS from '@dr.pogodin/react-native-fs';

import NativeAnswerExport from '../specs/NativeAnswerExport';
import {chatSessionRepository} from '../repositories/ChatSessionRepository';
import {exportHtml} from './exportHtml';
import {derivedText, userId} from './chat';

export type AnswerFormat = 'png' | 'pdf' | 'md' | 'txt' | 'html';
type SaveFormat = AnswerFormat | 'json';
export const answerFormats: AnswerFormat[] = Platform.OS === 'android'
  ? ['png', 'pdf', 'html', 'md', 'txt'] : ['html', 'md', 'txt'];

export const supportsDirectSave = () =>
  Platform.OS === 'android' && Number(Platform.Version) >= 29;

let exporting = false;

/** Local-only export to Downloads on modern Android; legacy share elsewhere. No reasoning metadata,
 * remote URLs fetched, or attachment paths.
 */
export async function saveAnswer(text: string, format: SaveFormat): Promise<void> {
  if (exporting) return;
  exporting = true;
  try {
    if (!text.trim()) throw new Error('No visible text to export.');
    const payload = format === 'html' ? exportHtml(text) : text;
    if (supportsDirectSave()) {
      if (!NativeAnswerExport) throw new Error('Native export is not available.');
      const saved = await NativeAnswerExport.saveToDownloads(payload, format);
      Alert.alert('Guardado / Saved', saved);
      return;
    }
    let path: string;
    if (format === 'png' || format === 'pdf') {
      if (!NativeAnswerExport) throw new Error('Native export is not available.');
      path = await NativeAnswerExport.render(text, format);
    } else {
      path = `${RNFS.CachesDirectoryPath}/PocketPal-${Date.now()}.${format}`;
      await RNFS.writeFile(path, payload, 'utf8');
    }
    const types = {png: 'image/png', pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain', json: 'application/json', html: 'text/html'};
    await Share.open({url: `file://${path}`, type: types[format], failOnCancel: false});
  } catch (error) {
    Alert.alert('Export / Exportar', error instanceof Error ? error.message : String(error));
  } finally {
    exporting = false;
  }
}

export async function saveConversation(sessionId: string, format: AnswerFormat): Promise<void> {
  try {
    const data = await chatSessionRepository.getSessionById(sessionId);
    if (!data) throw new Error('Chat not found.');
    const text = [data.session.title, ...[...data.messages].reverse().map(msg =>
      `${msg.author === userId ? 'User' : 'Assistant'}\n\n${derivedText(msg.toMessageObject())}`)].join('\n\n---\n\n');
    await saveAnswer(text, format);
  } catch (error) {
    Alert.alert('Export / Exportar', error instanceof Error ? error.message : String(error));
  }
}
