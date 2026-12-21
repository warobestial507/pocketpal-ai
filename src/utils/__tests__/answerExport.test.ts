import {Alert, Platform} from 'react-native';
import Share from 'react-native-share';
import NativeAnswerExport from '../../specs/NativeAnswerExport';
import {saveAnswer} from '../answerExport';

jest.mock('react-native', () => ({
  Platform: {OS: 'android', Version: 37},
  Alert: {alert: jest.fn()},
}));
jest.mock('react-native-share', () => ({open: jest.fn().mockResolvedValue({})}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache', writeFile: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../specs/NativeAnswerExport', () => ({
  __esModule: true,
  default: {
    saveToDownloads: jest.fn().mockResolvedValue('Download/PocketPal/example.pdf'),
    render: jest.fn().mockResolvedValue('/cache/example.pdf'),
  },
}));
jest.mock('../../repositories/ChatSessionRepository', () => ({chatSessionRepository: {}}));
jest.mock('../chat', () => ({derivedText: jest.fn(), userId: 'user'}));

describe('direct answer export', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (Platform as any).Version = 37;
  });

  it.each(['png', 'pdf', 'md', 'txt', 'json'] as const)(
    'saves %s without opening the share chooser',
    async format => {
      await saveAnswer('Visible response', format);
      expect(NativeAnswerExport?.saveToDownloads).toHaveBeenCalledWith('Visible response', format);
      expect(Share.open).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith('Guardado / Saved', 'Download/PocketPal/example.pdf');
    },
  );

  it('reports a failed save without falling back to sharing', async () => {
    (NativeAnswerExport?.saveToDownloads as jest.Mock).mockRejectedValueOnce(new Error('Disk full'));
    await saveAnswer('Response', 'pdf');
    expect(Share.open).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Export / Exportar', 'Disk full');
  });

  it('preserves legacy share on Android 9', async () => {
    (Platform as any).Version = 28;
    await saveAnswer('Response', 'pdf');
    expect(NativeAnswerExport?.saveToDownloads).not.toHaveBeenCalled();
    expect(NativeAnswerExport?.render).toHaveBeenCalledWith('Response', 'pdf');
    expect(Share.open).toHaveBeenCalled();
  });
});
