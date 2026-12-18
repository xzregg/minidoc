import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CherryEditor } from './CherryEditor';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-shell';

jest.mock('@tauri-apps/api/core', () => ({
  invoke: jest.fn(),
  convertFileSrc: (p: string) => `asset://localhost${encodeURIComponent(p)}`,
}));

jest.mock('@tauri-apps/plugin-dialog', () => ({
  save: jest.fn(),
}));

jest.mock('@tauri-apps/plugin-shell', () => ({
  open: jest.fn(),
}));

const fileState = {
  currentFile: {
    path: '/Users/xzr/docs/note.md',
    name: 'note.md',
    content: '![本地图](./img/a.png)\n\n![网络图](https://example.com/b.png)',
    modified: false,
  },
  updateContent: jest.fn(),
  reloadVersion: 0,
  openFile: jest.fn(),
  setHighlightedPath: jest.fn(),
};

jest.mock('../../stores/fileStore', () => ({
  useFileStore: Object.assign(
    (selector: (state: any) => any) => selector(fileState),
    { getState: () => fileState },
  ),
}));

const editorState = {
  options: {
    fontSize: 14,
    showLineNumbers: true,
    wordWrap: true,
    theme: 'light',
    autoSave: true,
  },
  syncWithSettings: jest.fn(),
  isPreviewOnly: false,
  savedEditorWidth: null,
  setSavedEditorWidth: jest.fn(),
};

jest.mock('../../stores/editorStore', () => ({
  useEditorStore: (selector?: (state: any) => any) => (selector ? selector(editorState) : editorState),
}));

const toastError = jest.fn();
jest.mock('../ui/Toast', () => ({
  useToast: () => ({ success: jest.fn(), error: toastError }),
}));

describe('CherryEditor 图片链接渲染', () => {
  beforeEach(() => {
    // 模拟 Tauri 运行时注入的全局
    (window as any).__TAURI_INTERNALS__ = {
      convertFileSrc: (p: string) => `asset://localhost${encodeURIComponent(p)}`,
    };
  });

  it('相对路径图片转换为 asset URL，网络图片保持原样', async () => {
    const { container } = render(<CherryEditor />);

    await waitFor(() => {
      const imgs = container.querySelectorAll('.cherry-previewer img');
      expect(imgs.length).toBe(2);
    });

    const imgs = container.querySelectorAll('.cherry-previewer img');
    expect(imgs[0].getAttribute('src')).toBe('asset://localhost%2FUsers%2Fxzr%2Fdocs%2Fimg%2Fa.png');
    expect(imgs[1].getAttribute('src')).toBe('https://example.com/b.png');
  });
});

describe('CherryEditor 图片链接预览', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (window as any).__TAURI_INTERNALS__ = {};
    fileState.currentFile = {
      path: '/Users/xzr/docs/note.md',
      name: 'note.md',
      content: '[手机加号菜单，390px](menu-390.png)',
      modified: false,
    };
  });

  it.each([
    ['![本地图](./img/a.png)', 'asset://localhost%2FUsers%2Fxzr%2Fdocs%2Fimg%2Fa.png'],
    ['![网络图](https://example.com/image.png)', 'https://example.com/image.png'],
  ])('双击正文图片 %s 在当前窗口预览', async (markdown, src) => {
    fileState.currentFile.content = markdown;
    const { container } = render(<CherryEditor />);
    const img = await waitFor(() => {
      const element = container.querySelector('.cherry-previewer img');
      expect(element).not.toBeNull();
      return element!;
    });
    const dblclick = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    fireEvent(img, dblclick);
    expect(dblclick.defaultPrevented).toBe(true);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', src);
    expect(open).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('表格中包在链接里的图片点击后在当前窗口预览', async () => {
    fileState.currentFile.content = '| 截图 |\n| --- |\n| [![首页](mdbook/assets/field-notes-official.png)](mdbook/assets/field-notes-official.png) |';
    const { container } = render(<CherryEditor />);
    const img = await waitFor(() => {
      const element = container.querySelector('.cherry-previewer a img');
      expect(element).not.toBeNull();
      return element!;
    });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    fireEvent(img, click);
    expect(click.defaultPrevented).toBe(true);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', 'asset://localhost%2FUsers%2Fxzr%2Fdocs%2Fmdbook%2Fassets%2Ffield-notes-official.png');
    expect(open).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('点击相对图片链接在当前窗口显示图片，阻止默认导航和外部打开', async () => {
    const { container } = render(<CherryEditor />);
    const link = await waitFor(() => {
      const element = container.querySelector('.cherry-previewer a');
      expect(element).not.toBeNull();
      return element!;
    });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    fireEvent(link, click);

    expect(click.defaultPrevented).toBe(true);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    expect(within(dialog).getByRole('img')).toHaveAttribute(
      'src', 'asset://localhost%2FUsers%2Fxzr%2Fdocs%2Fmenu-390.png',
    );
    expect(open).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    expect(fileState.openFile).not.toHaveBeenCalled();
  });

  it.each([
    ['../截图/%E8%8F%9C%E5%8D%95%20390.PNG?view=1#preview', 'asset://localhost%2FUsers%2Fxzr%2F%E6%88%AA%E5%9B%BE%2F%E8%8F%9C%E5%8D%95%20390.PNG'],
    ['/Users/xzr/截图/menu.webp', 'asset://localhost%2FUsers%2Fxzr%2F%E6%88%AA%E5%9B%BE%2Fmenu.webp'],
    ['file:///Users/xzr/截图/menu.jpg', 'asset://localhost%2FUsers%2Fxzr%2F%E6%88%AA%E5%9B%BE%2Fmenu.jpg'],
    ['https://example.com/menu.png?size=390#preview', 'https://example.com/menu.png?size=390#preview'],
    ['//example.com/menu.gif', '//example.com/menu.gif'],
  ])('图片链接 %s 使用正确的预览地址', async (href, expectedSrc) => {
    fileState.currentFile.content = `[截图](${href})`;
    const { container } = render(<CherryEditor />);
    const link = await waitFor(() => {
      const element = container.querySelector('.cherry-previewer a');
      expect(element).not.toBeNull();
      return element!;
    });
    fireEvent.click(link);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', expectedSrc);
    expect(open).not.toHaveBeenCalled();
    expect(fileState.openFile).not.toHaveBeenCalled();
  });

  it.each(['关闭', 'Escape'])('通过 %s 关闭图片预览', async (action) => {
    const { container } = render(<CherryEditor />);
    fireEvent.click(container.querySelector('.cherry-previewer a')!);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    if (action === '关闭') fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    else fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fileState.currentFile.path).toBe('/Users/xzr/docs/note.md');
  });

  it('图片加载失败时显示提示，仍可关闭预览', async () => {
    const { container } = render(<CherryEditor />);
    fireEvent.click(container.querySelector('.cherry-previewer a')!);
    const dialog = await screen.findByRole('dialog', { name: '图片预览' });
    fireEvent.error(within(dialog).getByRole('img'));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('图片加载失败，请检查图片路径或文件是否存在');
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('CherryEditor 文档链接导航', () => {
  async function clickLink(container: HTMLElement) {
    const link = await waitFor(() => {
      const element = container.querySelector('.cherry-previewer a');
      expect(element).not.toBeNull();
      return element!;
    });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    return click;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    fileState.currentFile = {
      path: '/Users/xzr/docs/需求/评审.md',
      name: '评审.md',
      content: '[云打印配置与补打](../操作手册/云打印配置与补打.md)',
      modified: false,
    };
    jest.mocked(invoke).mockImplementation(async (command) => {
      if (command === 'read_file') return '# 云打印';
      if (command === 'get_file_mtime') return 123;
      return undefined;
    });
    jest.mocked(open).mockResolvedValue(undefined);
  });

  it('点击中文相对文档链接时阻止新窗口，并在当前编辑器打开目标文件', async () => {
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);

    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(fileState.openFile).toHaveBeenCalledWith({
      path: '/Users/xzr/docs/操作手册/云打印配置与补打.md',
      name: '云打印配置与补打.md',
      content: '# 云打印',
      modified: false,
      fileMtime: 123,
    }));
    expect(open).not.toHaveBeenCalled();
  });

  it('解码路径中的中文和空格，并忽略链接的查询和片段部分', async () => {
    fileState.currentFile.content = '[说明](./%E8%AF%B4%E6%98%8E%20v2.md?view=1#步骤)';
    const { container } = render(<CherryEditor />);
    await clickLink(container);
    await waitFor(() => expect(fileState.openFile).toHaveBeenCalledWith(expect.objectContaining({
      path: '/Users/xzr/docs/需求/说明 v2.md',
      name: '说明 v2.md',
    })));
  });

  it('切换文档前保存当前修改', async () => {
    fileState.currentFile.modified = true;
    const { container } = render(<CherryEditor />);
    await clickLink(container);
    await waitFor(() => expect(fileState.openFile).toHaveBeenCalled());
    expect(invoke).toHaveBeenNthCalledWith(1, 'write_file', {
      path: '/Users/xzr/docs/需求/评审.md',
      content: fileState.currentFile.content,
    });
    expect(invoke).toHaveBeenNthCalledWith(2, 'read_file', {
      path: '/Users/xzr/docs/操作手册/云打印配置与补打.md',
    });
  });

  it.each(['write_file', 'read_file'])('%s 失败时显示错误并保留当前文档', async (failedCommand) => {
    fileState.currentFile.modified = true;
    jest.mocked(invoke).mockImplementation(async (command) => {
      if (command === failedCommand) throw new Error('文件不可访问');
      return undefined;
    });
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('打开文档失败: 文件不可访问'));
    expect(fileState.openFile).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('网页中的 Markdown 链接仍通过系统浏览器打开', async () => {
    fileState.currentFile.content = '[网上文档](https://example.com/guide.md)';
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith('https://example.com/guide.md');
    expect(invoke).not.toHaveBeenCalled();
    expect(fileState.openFile).not.toHaveBeenCalled();
  });

  it('文档内锚点不被作为本地文件打开', async () => {
    fileState.currentFile.content = '[跳转](#guide.md)';
    const { container } = render(<CherryEditor />);
    await clickLink(container);
    expect(invoke).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(fileState.openFile).not.toHaveBeenCalled();
  });

  it('本地 HTML 报告交给系统默认应用，并阻止新窗口导航', async () => {
    fileState.currentFile.content = '[逐项证据和截图](workflow-recovery/report.html)';
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('open_in_browser', {
      path: '/Users/xzr/docs/需求/workflow-recovery/report.html',
    }));
    expect(fileState.openFile).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ['../codex-cli-check.4Lvg9Y/mcp_read.log', '/Users/xzr/docs/codex-cli-check.4Lvg9Y/mcp_read.log'],
    ['hub-cli.json', '/Users/xzr/docs/需求/hub-cli.json'],
    ['报告.PDF', '/Users/xzr/docs/需求/报告.PDF'],
    ['附件/表格.xlsx', '/Users/xzr/docs/需求/附件/表格.xlsx'],
    ['附件/方案.docx', '/Users/xzr/docs/需求/附件/方案.docx'],
    ['附件/演示.pptx', '/Users/xzr/docs/需求/附件/演示.pptx'],
    ['附件/录屏.mp4', '/Users/xzr/docs/需求/附件/录屏.mp4'],
    ['附件/资料.zip', '/Users/xzr/docs/需求/附件/资料.zip'],
    ['../.evidence/server.log', '/Users/xzr/docs/.evidence/server.log'],
    ['附件/README', '/Users/xzr/docs/需求/附件/README'],
    ['附件/', '/Users/xzr/docs/需求/附件/'],
    ['/tmp/report.html', '/tmp/report.html'],
    ['file:///tmp/%E6%8A%A5%E5%91%8A%20v2.html', '/tmp/报告 v2.html'],
    ['附件/%E6%97%A5%E5%BF%97%20v2.log?view=1#summary', '/Users/xzr/docs/需求/附件/日志 v2.log'],
  ])('不支持的文件或目录链接 %s 显示提示并阻止导航', async (href, path) => {
    fileState.currentFile.content = `[附件](${href})`;
    fileState.currentFile.modified = true;
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    if (/\.html?$/i.test(path)) {
      await waitFor(() => expect(invoke).toHaveBeenCalledWith('open_in_browser', { path }));
    } else {
      await waitFor(() => expect(toastError).toHaveBeenCalledWith('暂不支持打开此文件或目录链接'));
      expect(invoke).not.toHaveBeenCalled();
    }
    expect(fileState.openFile).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it.each(['file:///tmp/guide.md', '/tmp/guide.markdown', '/tmp/guide.mkd', '/tmp/guide.mdwn'])(
    'Markdown 链接 %s 仍在当前编辑器打开', async (href) => {
      fileState.currentFile.content = `[文档](${href})`;
      const { container } = render(<CherryEditor />);
      const click = await clickLink(container);
      expect(click.defaultPrevented).toBe(true);
      await waitFor(() => expect(fileState.openFile).toHaveBeenCalledWith(expect.objectContaining({
        path: href.replace('file://', ''),
      })));
      expect(invoke).not.toHaveBeenCalledWith('open_in_browser', expect.anything());
    },
  );

  it('打开其他文件失败时提示错误，保留当前文档', async () => {
    fileState.currentFile.content = '[报告](missing.html)';
    jest.mocked(invoke).mockRejectedValue(new Error('无法打开文件'));
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('打开文件失败: 无法打开文件'));
    expect(fileState.openFile).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('未保存文档的相对文件链接不意外导航', async () => {
    fileState.currentFile.path = '';
    fileState.currentFile.content = '[日志](server.log)';
    const { container } = render(<CherryEditor />);
    const click = await clickLink(container);
    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('打开文件失败: 请先保存当前文档，再打开相对链接'));
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each(['#server.log', '?view=1', 'mailto:test@example.com'])(
    '%s 不被解析成本地文件', async (href) => {
      fileState.currentFile.content = `[跳转](${href})`;
      const { container } = render(<CherryEditor />);
      await clickLink(container);
      expect(invoke).not.toHaveBeenCalled();
      expect(fileState.openFile).not.toHaveBeenCalled();
    },
  );
});

describe('CherryEditor 不支持的协议链接', () => {
  it.each(['unknown://open/file', 'tauri://localhost/unsupported.zip', 'javascript:alert(1)'])(
    '拦截 %s，保留当前文档', async (href) => {
      jest.clearAllMocks();
      fileState.currentFile = { path: '/Users/xzr/docs/note.md', name: 'note.md', content: '[链接](placeholder)', modified: false };
      const { container } = render(<CherryEditor />);
      const link = container.querySelector('.cherry-previewer a')!;
      link.setAttribute('href', href);
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      fireEvent(link, click);
      expect(click.defaultPrevented).toBe(true);
      expect(toastError).toHaveBeenCalledWith('暂不支持打开此协议的链接');
      expect(open).not.toHaveBeenCalled();
      expect(invoke).not.toHaveBeenCalled();
      expect(fileState.openFile).not.toHaveBeenCalled();
    },
  );
});
