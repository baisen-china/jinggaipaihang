# 井盖英雄榜

> 发现、记录、分享全国井盖信息，按生产日期排名，探索井盖背后的历史

## 功能特性

- 🏆 **英雄排行榜**：按生产日期从早到晚排名，发现最古老的井盖
- 🔍 **智能筛选**：按省份/城市/区县、年月筛选井盖
- 📤 **上传记录**：拍照上传井盖信息，贡献你的发现
- 💬 **评论互动**：每个井盖支持评论和回复
- 📍 **自动定位**：调用手机GPS获取经纬度
- 📱 **响应式设计**：完美支持电脑和手机访问

## 技术栈

- **前端**：纯 HTML/CSS/JavaScript（无框架，轻量级）
- **后端**：Node.js + Express
- **数据库**：SQLite（better-sqlite3）
- **认证**：JWT + bcryptjs

## 部署指南

### 一、部署后端到 Render（推荐免费方案）

1. 注册 [Render](https://render.com/) 账号
2. 创建新的 Web Service
3. 连接你的 GitHub 仓库
4. 设置：
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Environment**: `Node`
5. 添加环境变量：
   - `JWT_SECRET`: 随机字符串（用于JWT签名）
   - `NODE_ENV`: `production`
6. 部署完成后获得后端URL，如：`https://manhole-hero.onrender.com`

### 二、部署前端到 GitHub Pages

1. 修改 `frontend/index.html` 中的 API 地址：
   ```javascript
   const API_BASE = 'https://your-backend-url.onrender.com/api';
   ```

2. 创建 GitHub 仓库，上传 `frontend` 文件夹内容

3. 在仓库设置中开启 GitHub Pages：
   - Settings → Pages → Source: Deploy from a branch
   - Branch: main, Folder: / (root)

4. 访问 `https://your-username.github.io/your-repo-name`

### 三、本地开发

```bash
# 克隆仓库
git clone https://github.com/your-username/manhole-hero.git
cd manhole-hero

# 安装后端依赖
cd backend
npm install

# 启动后端
npm start

# 用任意HTTP服务器启动前端
cd ../frontend
npx serve .
# 或直接用浏览器打开 index.html
```

## 项目结构

```
manhole-hero/
├── backend/
│   ├── server.js          # 主服务文件
│   ├── package.json       # 依赖配置
│   ├── .env.example       # 环境变量示例
│   └── .gitignore
├── frontend/
│   └── index.html         # 前端单页应用
├── render.yaml            # Render部署配置
└── README.md
```

## API 接口

### 用户相关
- `POST /api/register` - 注册
- `POST /api/login` - 登录
- `GET /api/user` - 获取当前用户信息

### 井盖相关
- `GET /api/manholes` - 获取井盖列表（支持筛选）
- `GET /api/manholes/:id` - 获取井盖详情
- `POST /api/manholes` - 上传井盖（需登录）

### 评论相关
- `GET /api/manholes/:id/comments` - 获取评论
- `POST /api/manholes/:id/comments` - 发表评论（需登录）

### 统计
- `GET /api/stats` - 获取统计数据

## 许可证

MIT License
