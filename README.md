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

## 校园助手「喻栗」

点击页面右侧居中的松鼠，可询问站内功能、食堂、校车和研讨室。发送时会将当前栏目、近期对话和站内公共资料交给 DeepSeek。助手不会自动读取个人课表、成绩或预约记录。

在后端设置环境变量 `DEEPSEEK_API_KEY`，或在 `apps/api/.env.local` 填写 `DEEPSEEK_API_KEY=你的密钥`。本地密钥文件已加入 Git 忽略规则，保存后再次打开助手即可使用。

全站共用 5 元累计预算。本地独立运行使用 SQLite，上线后可与本地共用 Supabase 账本。服务会先按最高可能用量预留额度，再根据模型返回的用量结算。余额不足以覆盖下一次回答时，助手会暂停并显示提醒。遇到超时等无法核实用量的情况，会保留该次预留。

## Vercel 与 Supabase

Vercel 项目从仓库根目录构建，静态页面与 API 共用域名。云端私信按需轮询。Supabase 的私有 schema 存储校园数据与助手累计用量。每次写入使用行锁和事务，公开体验身份与注册用户使用独立的数据空间。

数据库初始化脚本位于 `docs/cloud-workspace.sql`。服务端角色需要该 schema 的 USAGE 以及两张表的 SELECT、UPDATE 权限。生产环境配置 `DB_DRIVER=postgres`、`DATABASE_URL`、`SUPABASE_CA_BASE64`、`JWT_SECRET`、`JWT_REFRESH_SECRET`、`ANON_PEPPER`、`DEEPSEEK_API_KEY`。前端构建启用 `VITE_CLOUD_POLLING=1`。本地后端可在忽略提交的 `apps/api/.env.budget.local` 配置仅有账本权限的 `BUDGET_DATABASE_URL` 和相同的 CA。将已有累计用量迁入云端账本后，再启用云端模型调用。
