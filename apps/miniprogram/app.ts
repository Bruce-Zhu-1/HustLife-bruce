declare const App: any;
import { ensureMiniLogin } from './utils/api';

App({
  onLaunch() {
    ensureMiniLogin('student').catch((err) => {
      console.warn('[HustLife MiniProgram] 初始登录待连接后端:', err.message);
    });
  },
});
