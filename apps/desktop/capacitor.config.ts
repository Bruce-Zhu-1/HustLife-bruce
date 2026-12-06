/**
 * Capacitor 移动 App（Android / iOS）封装配置
 * 复用 apps/web/dist 构建产物，后期只需执行 `npx cap add android` / `npx cap add ios` 即可出原生安装包
 */
const config = {
  appId: 'edu.hust.hustlife',
  appName: 'HustLife 华中大校脉',
  webDir: '../web/dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_hustlife',
      iconColor: '#004C97',
    },
  },
};

export default config;
