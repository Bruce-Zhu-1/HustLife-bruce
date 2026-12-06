import path from 'node:path';
import fs from 'node:fs';
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, Notification, Tray, dialog, nativeImage } from 'electron';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

const WEB_DEV_URL = process.env.HUSTLIFE_WEB_URL ?? 'http://localhost:5173';
const WEB_DIST_HTML = path.resolve(__dirname, '../../web/dist/index.html');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    title: 'HustLife · 华中大校脉 (明德厚学，求是创新)',
    backgroundColor: '#0b1220',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.NODE_ENV === 'development' || !fs.existsSync(WEB_DIST_HTML)) {
    mainWindow.loadURL(WEB_DEV_URL);
  } else {
    mainWindow.loadFile(WEB_DIST_HTML);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupTray() {
  try {
    const iconPath = path.resolve(__dirname, '../../web/public/hustlife-icon.svg');
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip('HustLife · 华中大校脉');
    const menu = Menu.buildFromTemplate([
      { label: '显示 HustLife 主窗口', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      {
        label: '发送课前桌面提醒测试',
        click: () => {
          new Notification({
            title: '🌲 HustLife 华中大课前提醒',
            body: '10 分钟后：东九教学楼 D302《软件工程》，请注意跨区通勤！',
          }).show();
        },
      },
      { type: 'separator' },
      { label: '退出 HustLife', click: () => app.quit() },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch {
    // Headless or missing tray support on minimal Linux WM
  }
}

app.whenReady().then(() => {
  createWindow();
  setupTray();

  // 全局快捷呼出窗口：Ctrl/Cmd + Shift + H
  globalShortcut.register('CommandOrControl+Shift+H', () => {
    if (!mainWindow) {
      createWindow();
      return;
    }
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // 原生桌面通知桥接
  ipcMain.handle('hustlife:notify', (_event, payload: { title: string; body: string }) => {
    if (Notification.isSupported()) {
      new Notification({ title: payload.title, body: payload.body }).show();
    }
    return { ok: true };
  });

  // 原生文件保存对话窗（导出 .ics 日历文件到本地）
  ipcMain.handle('hustlife:save-ics', async (_event, icsContent: string) => {
    const res = await dialog.showSaveDialog({
      title: '导出 HustLife 华中大个人日程 (.ics)',
      defaultPath: 'hustlife-schedule.ics',
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, icsContent, 'utf8');
    return { saved: true, path: res.filePath };
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
