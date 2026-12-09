# Unison 前端

Unison 是一个群聊工具：用户用设备密钥自动建立身份，创建或加入房间，与房间成员和 Unison AI 一起聊天。前端负责界面与交互，所有状态写入、身份校验和模型调用都由后端完成。

当前阶段前端只保留首页和身份层，房间相关页面会在此基础上继续补充。

## 环境要求

- Node.js 20 或更新版本
- npm，执行 `npm install` 即可，无需全局工具

## 常用命令

```bash
npm install        # 安装依赖
npm run dev        # 开发服务器，支持热更新
npm run build      # 构建生产包到 dist/
npm run preview    # 本地预览生产包
npm run check      # svelte-check 与 tsc，必须零错误
npm run lint       # eslint 检查
npm run lint:fix   # 自动修复可修复的 lint 问题
npm run format     # prettier 格式化
```

合并前的质量门槛是 `npm run check`，`svelte-check` 与 `tsc` 都必须零错误。严格编译选项写在 `tsconfig.app.json` 中，不在命令行临时添加。

## 目录结构

```text
src/
├── assets/                  静态图片与字体
├── common/
│   ├── api/                 请求客户端、接口定义、响应信封与错误映射
│   └── stores/              跨页面共享状态(*.svelte.ts)
├── lib/
│   ├── components/ui/       shadcn-svelte 生成组件(不要手改)
│   └── utils.ts             通用工具函数
├── pages/Home.svelte        首页
├── App.svelte               外壳：顶栏、抽屉菜单与路由出口
├── app.css                  Tailwind 入口与设计变量
├── main.ts                  应用挂载入口
└── vite-env.d.ts            Vite 环境变量类型
```

只有 `common/stores/` 存放跨页面状态。`lib/components/ui` 是生成代码，不要手动修改；需要复用的自定义封装可以新建 `common/components/` 存放。

## 路径别名

| 别名     | 指向        |
| -------- | ----------- |
| `@/*`    | `src/*`     |
| `$lib/*` | `src/lib/*` |

两个别名同时在 `vite.config.ts` (打包) 和 `tsconfig.app.json` (类型检查) 中配置。跨目录导入必须使用别名，不允许 `../../` 这类相对路径。

## 路由

路由使用 [svelte-spa-router](https://github.com/ItalyPaleAle/svelte-spa-router)，采用哈希路由。路由表写在 `App.svelte`：

```ts
const routes: RouteDefinition = {
  "/": Home,
  "*": Home,
};
```

当前只有首页 `/`，未知路径也会回到首页。抽屉菜单的入口在 `App.svelte` 的 `menuEntries` 中维护。

新增页面时：

1. 在 `pages/` 下创建页面组件；
2. 在 `App.svelte` 导入并注册到 `routes`；
3. 需要出现在菜单时，同步补充 `menuEntries`。

页面组件通过 `params` 属性接收路由参数，跳转使用 `svelte-spa-router` 提供的 `push`、`pop`、`replace`。

## 身份流程

设备身份由前端生成并保存在浏览器 localStorage 中，键名为 `unison.identity.deviceSecret`，值为 32 字节随机数的十六进制字符串。localStorage 不可用时退化为内存存储，保证当前会话仍可使用。

- 应用挂载时调用 `identity.ensure()`：读取设备密钥，通过 `POST /api/identity` 换取 httpOnly Cookie `unison_session`，并拿到用户资料；
- 身份默认 24 小时滑动过期，任何通过鉴权的请求都会顺延；
- 销毁身份调用 `DELETE /api/identity`，清除本地设备密钥后立即重新建立身份，界面不会停留在未登录状态；
- `identity` store 暴露 `user`、`status`、`errorMessage`，其中 `status` 为 `idle`、`loading`、`ready`、`error` 四种状态。

## API 客户端

`common/api/` 按职责拆分：

- `endpoints.ts`：集中维护接口路径；
- `rest-client.ts`：统一请求，负责超时、Cookie、响应信封解析和错误抛出；
- `response-envelope.ts`：`{ code, message, payload }` 信封定义与守卫；
- `error-codes.ts`：业务码常量；
- `messages.ts`：后端英文错误到中文提示的映射；
- `types.ts`：接口数据类型；
- `identity.ts`：身份接口封装；
- `index.ts`：统一导出。

约定：

- 所有 JSON 接口都返回 HTTP 200，业务结果放在顶层 `code`；只根据 `code` 分支，不根据 HTTP 状态判断；
- 请求默认 10 秒超时，并携带 `credentials: "include"`；
- `ApiError.code` 为 `0` 表示网络错误，`-1` 表示响应格式错误，其余为后端业务码；
- 当前已封装 `GET /api/health`、`POST /api/identity`、`POST /api/identity/renew`、`DELETE /api/identity`。

## 环境变量

复制 `.env.example` 为 `.env.local` 或 `.env` 后按需修改：

```bash
# 浏览器访问的接口前缀，保持 /api 让 Vite 代理转发
VITE_API_BASE=/api

# Vite 开发代理的后端地址，只在开发服务器生效
UNISON_BACKEND_URL=http://127.0.0.1:3000
```

浏览器请求 `VITE_API_BASE` (默认 `/api`)，开发时由 Vite 把 `/api` 代理到 `UNISON_BACKEND_URL`。只有后端为该来源配置了 CORS 时，才把 `VITE_API_BASE` 设为绝对地址。Vite 只向浏览器暴露 `VITE_` 前缀的变量。

## 代码约定

- 页面文案使用中文，代码注释、日志和后端报错使用英文；
- 禁止魔法缩写，例如 `idx`、`cnt`，一律使用完整单词；
- `lib/components/ui` 为生成组件，不手动修改；
- 跨页面状态统一放在 `common/stores/`，页面不直接持有全局状态。
