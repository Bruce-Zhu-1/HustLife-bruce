# HustLife-bruce

华中大校园生活平台，提供课表、地图、自习预约、食堂与校车、校园社区和社团活动。演示使用本地 SQLite 和角色账号。

## 本地启动

安装 Node.js 22.5 或更新版本，在项目根目录执行：

```sh
npm ci
npm --workspace=@hustlife/shared run build
npm run dev
```

打开 <http://localhost:5173>，选择一个演示身份进入。API 健康检查位于 <http://localhost:3001/health>，接口文档位于 <http://localhost:3001/docs>。首次启动会生成本地数据库和本机开发密钥。

## 构建和测试

```sh
npm run build
npm test
```

前端位于 `apps/web`，后端位于 `apps/api`，共享类型与逻辑位于 `packages/shared`。演示身份切换供本地体验使用。
