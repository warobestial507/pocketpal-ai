import {Alert, Platform} from 'react-native';
import Share from 'react-native-share';
import * as RNFS from '@dr.pogodin/react-native-fs';

import NativeAnswerExport from '../specs/NativeAnswerExport';
import {chatSessionRepository} from '../repositories/ChatSessionRepository';
import {derivedText, userId} from './chat';

export type AnswerFormat = 'png' | 'pdf' | 'md' | 'txt';
export const answerFormats: AnswerFormat[] = Platform.OS === 'android'
  ? ['png', 'pdf', 'md', 'txt'] : ['md', 'txt'];

let exporting = false;

/** Local-only export, with the system share chooser. No reasoning metadata,
 * remote URLs fetched, or attachment paths.
 */
export async function shareAnswer(text: string, format: AnswerFormat): Promise<void> {
  if (exporting) return;
  exporting = true;
  try {
    if (!text.trim()) throw new Error('No visible text to export.');
    let path: string;
    if (format === 'png' || format === 'pdf') {
      if (!NativeAnswerExport) throw new Error('Native export is not available.');
      path = await NativeAnswerExport.render(text, format);
    } else {
      path = `${RNFS.CachesDirectoryPath}/PocketPal-${Date.now()}.${format}`;
      await RNFS.writeFile(path, text, 'utf8');
    }
    const types = {png: 'image/png', pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain'};
    await Share.open({url: `file://${path}`, type: types[format], failOnCancel: false});
  } catch (error) {
    Alert.alert('Export / Exportar', error instanceof Error ? error.message : String(error));
  } finally {
    exporting = false;
  }
}

export async function shareConversation(sessionId: string, format: AnswerFormat): Promise<void> {
  try {
    const data = await chatSessionRepository.getSessionById(sessionId);
    if (!data) throw new Error('Chat not found.');
    const text = [data.session.title, ...[...data.messages].reverse().map(msg =>
      `${msg.author === userId ? 'User' : 'Assistant'}\n\n${derivedText(msg.toMessageObject())}`)].join('\n\n---\n\n');
    await shareAnswer(text, format);
  } catch (error) {
    Alert.alert('Export / Exportar', error instanceof Error ? error.message : String(error));
  }
}
