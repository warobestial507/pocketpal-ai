import type {TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

export interface Spec extends TurboModule {
  render(text: string, format: string): Promise<string>;
  saveToDownloads(text: string, format: string): Promise<string>;
}

export default TurboModuleRegistry.get<Spec>('AnswerExport');
