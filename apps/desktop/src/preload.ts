import { contextBridge, ipcRenderer } from 'electron';

/**
 * 安全的桌面原生能力桥接（ContextBridge）
 * Web 端检测到 window.hustlifeDesktop 存在时即可自动启用原生托盘通知与文件导出
 */
contextBridge.exposeInMainWorld('hustlifeDesktop', {
  platform: process.platform,
  sendNotification: (title: string, body: string) =>
    ipcRenderer.invoke('hustlife:notify', { title, body }),
  saveIcsFile: (icsContent: string) =>
    ipcRenderer.invoke('hustlife:save-ics', icsContent),
});
