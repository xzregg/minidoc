import { act, render, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import App from './App';

const listeners = new Map<string, (event: { payload: string }) => Promise<void>>();
const openFile = jest.fn();
const setCurrentDirectory = jest.fn();
const setHighlightedPath = jest.fn();
const success = jest.fn();
const error = jest.fn();
const state = { currentFile: null, currentDirectory: null, openFile, setCurrentDirectory, setHighlightedPath };

jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('@tauri-apps/api/event', () => ({
  listen: jest.fn(async (name, callback) => { listeners.set(name, callback); return jest.fn(); }),
}));
jest.mock('@tauri-apps/api', () => ({ path: {
  extname: async (p: string) => p.split('.').pop(),
  basename: async (p: string) => p.split('/').pop(),
  dirname: async (p: string) => p.slice(0, p.lastIndexOf('/')),
} }));
jest.mock('./stores/fileStore', () => ({
  useFileStore: Object.assign(() => state, { getState: () => state }),
}));
jest.mock('./stores/uiStore', () => ({ useUIStore: () => ({ openSearch: jest.fn() }) }));
jest.mock('./hooks/useAutoSave', () => ({ useAutoSave: jest.fn() }));
jest.mock('./components/layout/MainLayout', () => ({ MainLayout: ({ children }: any) => children }));
jest.mock('./components/editor/CherryEditor', () => ({ CherryEditor: () => null }));
jest.mock('./components/dialogs', () => ({
  SettingsDialog: () => null, ExportDialog: () => null, WelcomeDialog: () => null, FileOpenDialog: () => null,
}));
jest.mock('./components/ui/Toast', () => ({ ToastContainer: () => null, useToast: () => ({ success, error }) }));

describe('拖入文本文件', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listeners.clear();
    jest.mocked(invoke).mockImplementation(async (command) => {
      if (command === 'is_directory') return false;
      if (command === 'read_file') return '示例文本';
      if (command === 'get_file_mtime') return 123;
      return undefined;
    });
  });

  async function drop(path: string) {
    render(<App />);
    await waitFor(() => expect(listeners.has('drag-drop-opened')).toBe(true));
    await act(async () => { await listeners.get('drag-drop-opened')!({ payload: path }); });
  }

  it.each(['note.txt', 'server.log', 'data.json', 'config.yaml', 'script.py', '.env', 'README', 'page.html'])(
    '拖入 %s 在当前窗口打开内容', async (name) => {
      await drop(`/docs/${name}`);
      expect(openFile).toHaveBeenCalledWith({ path: `/docs/${name}`, name, content: '示例文本', modified: false, fileMtime: 123 });
      expect(invoke).toHaveBeenCalledWith('read_file', { path: `/docs/${name}`, textOnly: true });
      expect(invoke).not.toHaveBeenCalledWith('launch_new_instance', expect.anything());
      expect(error).not.toHaveBeenCalled();
    },
  );

  it('二进制文件读取失败时保留当前文档', async () => {
    jest.mocked(invoke).mockImplementation(async (command) => {
      if (command === 'is_directory') return false;
      if (command === 'read_file') throw new Error('该文件不是文本文件');
      return undefined;
    });
    await drop('/docs/archive.zip');
    expect(openFile).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('处理拖拽失败：该文件不是文本文件');
  });

  it('拖入文件夹仍加载目录', async () => {
    jest.mocked(invoke).mockImplementation(async (command) => command === 'is_directory');
    await drop('/docs');
    expect(setCurrentDirectory).toHaveBeenCalledWith('/docs');
    expect(openFile).not.toHaveBeenCalled();
  });
});
