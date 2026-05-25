# 学习计划网页

一个中文学习计划单页应用，使用 Vite + React + TypeScript 构建。匿名用户可用浏览器本地存储创建学习计划；配置 Supabase 后可启用邮箱登录、云端同步、文件上传和公开 Skill 广场。

## 本地运行

```bash
npm install
npm run dev
```

## Supabase 配置

1. 在 Supabase SQL Editor 中执行 `supabase/schema.sql`。
2. 复制 `.env.example` 为 `.env`，填入：

```bash
VITE_SUPABASE_URL=你的项目地址
VITE_SUPABASE_ANON_KEY=你的 anon key
```

3. 重启开发服务器。

没有配置 Supabase 时，应用会自动进入本地模式，学习计划保存在 `localStorage` 中。

## 功能

- 创建、编辑、删除学习 Skill。
- 为 Skill 拆分多个学习任务，并设置单任务学习时长。
- 根据 Skill 名称跳转到 Bilibili 搜索页。
- 保存视频、网页、PDF、Word 等学习资料链接。
- 登录后上传文档到 Supabase Storage。
- 单任务倒计时、暂停、重置和到时提醒。
- 发布公开 Skill 模板，并从 Skill 广场复制到自己的学习计划。
