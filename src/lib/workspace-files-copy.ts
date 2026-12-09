export const workspaceFilesCopy = {
  en: {
    title: 'Files', key: 'API key', refresh: 'Refresh', upload: 'Upload file', uploading: 'Uploading…',
    scope: 'Files belong to the selected API key. Uploaded files cannot be downloaded directly.',
    noKeys: 'No eligible API key is available. Use an active ordinary key owned by you in this workspace.', keys: 'Open API Keys',
    empty: 'No files for this API key.', loading: 'Loading files…', delete: 'Delete', confirm: 'Confirm delete', cancel: 'Cancel',
    filename: 'File', size: 'Size', created: 'Uploaded', more: 'Load more', error: 'Could not load or update files. Refresh and try again.',
    tooLarge: 'Files must be 100 MiB or smaller.', choose: 'Choose a file',
  },
  'zh-CN': {
    title: '文件', key: 'API 密钥', refresh: '刷新', upload: '上传文件', uploading: '正在上传…',
    scope: '文件归属于所选 API 密钥。用户上传的文件不支持直接下载。',
    noKeys: '暂无符合条件的 API 密钥。请在当前工作区使用归属于自己的有效普通密钥。', keys: '打开 API Keys',
    empty: '此 API 密钥下还没有文件。', loading: '正在加载文件…', delete: '删除', confirm: '确认删除', cancel: '取消',
    filename: '文件', size: '大小', created: '上传时间', more: '加载更多', error: '无法加载或更新文件，请刷新后重试。',
    tooLarge: '文件不得超过 100 MiB。', choose: '选择文件',
  },
}

export type WorkspaceFileItem = { id: string; filename: string; mimeType: string; sizeBytes: number; createdAt: string; downloadable: false }
export type WorkspaceFileKey = { id: string; name: string }
export type WorkspaceFilesResponse = { keys: WorkspaceFileKey[]; files: WorkspaceFileItem[]; cursor: string | null; hasMore: boolean }
