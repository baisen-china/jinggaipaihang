const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'manhole-hero-secret-key-2024';

// 中间件
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// 确保上传目录存在
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// 初始化数据库
const db = new Database(path.join(__dirname, 'manhole.db'));

// 创建表
db.exec(`
  -- 用户表
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    account TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    province TEXT,
    city TEXT,
    district TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- 井盖表
  CREATE TABLE IF NOT EXISTS manholes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    cover_photo TEXT NOT NULL,
    environment_photo TEXT,
    production_year INTEGER NOT NULL,
    production_month INTEGER NOT NULL,
    province TEXT NOT NULL,
    city TEXT,
    district TEXT,
    latitude REAL,
    longitude REAL,
    material TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  -- 评论表
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    manhole_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    parent_id TEXT,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (manhole_id) REFERENCES manholes(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (parent_id) REFERENCES comments(id)
  );

  -- 创建索引
  CREATE INDEX IF NOT EXISTS idx_manholes_date ON manholes(production_year, production_month);
  CREATE INDEX IF NOT EXISTS idx_manholes_location ON manholes(province, city, district);
  CREATE INDEX IF NOT EXISTS idx_comments_manhole ON comments(manhole_id);
  CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id);
`);

// 文件上传配置（内存存储，转Base64）
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB限制
});

// JWT验证中间件
const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ error: '请先登录' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
};

// ========== 用户相关API ==========

// 注册
app.post('/api/register', async (req, res) => {
  try {
    const { username, account, password, phone, email, province, city, district } = req.body;
    
    if (!username || !account || !password || !province) {
      return res.status(400).json({ error: '请填写所有必填项' });
    }

    // 检查账号是否存在
    const existingUser = db.prepare('SELECT id FROM users WHERE account = ?').get(account);
    if (existingUser) {
      return res.status(400).json({ error: '该账号已被注册' });
    }

    // 加密密码
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // 创建用户
    const userId = uuidv4();
    db.prepare(`
      INSERT INTO users (id, username, account, password, phone, email, province, city, district)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, username, account, hashedPassword, phone || null, email || null, province, city || null, district || null);

    // 生成token
    const token = jwt.sign({ id: userId, username, account }, JWT_SECRET, { expiresIn: '7d' });

    res.json({ 
      success: true, 
      token,
      user: { id: userId, username, account, phone, email, province, city, district }
    });
  } catch (error) {
    console.error('注册错误:', error);
    res.status(500).json({ error: '注册失败，请稍后重试' });
  }
});

// 登录
app.post('/api/login', async (req, res) => {
  try {
    const { account, password } = req.body;
    
    if (!account || !password) {
      return res.status(400).json({ error: '请输入账号和密码' });
    }

    // 查找用户
    const user = db.prepare('SELECT * FROM users WHERE account = ?').get(account);
    if (!user) {
      return res.status(400).json({ error: '账号或密码错误' });
    }

    // 验证密码
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(400).json({ error: '账号或密码错误' });
    }

    // 生成token
    const token = jwt.sign({ id: user.id, username: user.username, account: user.account }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        account: user.account,
        phone: user.phone,
        email: user.email,
        province: user.province,
        city: user.city,
        district: user.district
      }
    });
  } catch (error) {
    console.error('登录错误:', error);
    res.status(500).json({ error: '登录失败，请稍后重试' });
  }
});

// 获取当前用户信息
app.get('/api/user', authMiddleware, (req, res) => {
  try {
    const user = db.prepare('SELECT id, username, account, phone, email, province, city, district, created_at FROM users WHERE id = ?').get(req.user.id);
    if (!user) {
      return res.status(404).json({ error: '用户不存在' });
    }
    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: '获取用户信息失败' });
  }
});

// ========== 井盖相关API ==========

// 上传井盖信息
app.post('/api/manholes', authMiddleware, upload.fields([
  { name: 'cover_photo', maxCount: 1 },
  { name: 'environment_photo', maxCount: 1 }
]), (req, res) => {
  try {
    const { production_year, production_month, province, city, district, latitude, longitude, material } = req.body;
    
    if (!production_year || !production_month || !province) {
      return res.status(400).json({ error: '请填写所有必填项' });
    }

    if (!req.files?.cover_photo?.[0]) {
      return res.status(400).json({ error: '请上传井盖照片' });
    }

    // 转换图片为Base64
    const coverPhoto = `data:${req.files.cover_photo[0].mimetype};base64,${req.files.cover_photo[0].buffer.toString('base64')}`;
    const environmentPhoto = req.files?.environment_photo?.[0] 
      ? `data:${req.files.environment_photo[0].mimetype};base64,${req.files.environment_photo[0].buffer.toString('base64')}`
      : null;

    const manholeId = uuidv4();
    db.prepare(`
      INSERT INTO manholes (id, user_id, cover_photo, environment_photo, production_year, production_month, province, city, district, latitude, longitude, material)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(manholeId, req.user.id, coverPhoto, environmentPhoto, parseInt(production_year), parseInt(production_month), province, city || null, district || null, latitude ? parseFloat(latitude) : null, longitude ? parseFloat(longitude) : null, material || null);

    res.json({ success: true, id: manholeId });
  } catch (error) {
    console.error('上传井盖错误:', error);
    res.status(500).json({ error: '上传失败，请稍后重试' });
  }
});

// 获取井盖列表（支持筛选）
app.get('/api/manholes', (req, res) => {
  try {
    const { province, city, district, year, month, page = 1, limit = 20 } = req.query;
    
    let sql = `
      SELECT m.*, u.username 
      FROM manholes m 
      JOIN users u ON m.user_id = u.id 
      WHERE 1=1
    `;
    const params = [];

    if (province) {
      sql += ' AND m.province = ?';
      params.push(province);
    }
    if (city) {
      sql += ' AND m.city = ?';
      params.push(city);
    }
    if (district) {
      sql += ' AND m.district = ?';
      params.push(district);
    }
    if (year) {
      sql += ' AND m.production_year = ?';
      params.push(parseInt(year));
    }
    if (month) {
      sql += ' AND m.production_month = ?';
      params.push(parseInt(month));
    }

    // 按生产日期排序（从早到晚）
    sql += ' ORDER BY m.production_year ASC, m.production_month ASC';

    // 分页
    const offset = (parseInt(page) - 1) * parseInt(limit);
    sql += ` LIMIT ? OFFSET ?`;
    params.push(parseInt(limit), offset);

    const manholes = db.prepare(sql).all(...params);

    // 获取总数
    let countSql = 'SELECT COUNT(*) as total FROM manholes WHERE 1=1';
    const countParams = [];
    if (province) {
      countSql += ' AND province = ?';
      countParams.push(province);
    }
    if (city) {
      countSql += ' AND city = ?';
      countParams.push(city);
    }
    if (district) {
      countSql += ' AND district = ?';
      countParams.push(district);
    }
    if (year) {
      countSql += ' AND production_year = ?';
      countParams.push(parseInt(year));
    }
    if (month) {
      countSql += ' AND production_month = ?';
      countParams.push(parseInt(month));
    }
    const { total } = db.prepare(countSql).get(...countParams);

    res.json({ manholes, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (error) {
    console.error('获取井盖列表错误:', error);
    res.status(500).json({ error: '获取数据失败' });
  }
});

// 获取单个井盖详情
app.get('/api/manholes/:id', (req, res) => {
  try {
    const manhole = db.prepare(`
      SELECT m.*, u.username, u.province as user_province, u.city as user_city
      FROM manholes m 
      JOIN users u ON m.user_id = u.id 
      WHERE m.id = ?
    `).get(req.params.id);

    if (!manhole) {
      return res.status(404).json({ error: '井盖不存在' });
    }

    res.json({ manhole });
  } catch (error) {
    res.status(500).json({ error: '获取数据失败' });
  }
});

// 获取省份列表
app.get('/api/provinces', (req, res) => {
  try {
    const provinces = db.prepare('SELECT DISTINCT province FROM manholes ORDER BY province').all();
    res.json({ provinces: provinces.map(p => p.province) });
  } catch (error) {
    res.status(500).json({ error: '获取省份列表失败' });
  }
});

// 获取城市列表
app.get('/api/cities/:province', (req, res) => {
  try {
    const cities = db.prepare('SELECT DISTINCT city FROM manholes WHERE province = ? AND city IS NOT NULL ORDER BY city').all(req.params.province);
    res.json({ cities: cities.map(c => c.city) });
  } catch (error) {
    res.status(500).json({ error: '获取城市列表失败' });
  }
});

// 获取区县列表
app.get('/api/districts/:province/:city', (req, res) => {
  try {
    const districts = db.prepare('SELECT DISTINCT district FROM manholes WHERE province = ? AND city = ? AND district IS NOT NULL ORDER BY district').all(req.params.province, req.params.city);
    res.json({ districts: districts.map(d => d.district) });
  } catch (error) {
    res.status(500).json({ error: '获取区县列表失败' });
  }
});

// ========== 评论相关API ==========

// 获取井盖评论
app.get('/api/manholes/:id/comments', (req, res) => {
  try {
    const comments = db.prepare(`
      SELECT c.*, u.username 
      FROM comments c 
      JOIN users u ON c.user_id = u.id 
      WHERE c.manhole_id = ? 
      ORDER BY c.created_at DESC
    `).all(req.params.id);

    // 构建评论树
    const commentMap = {};
    const rootComments = [];
    
    comments.forEach(comment => {
      comment.replies = [];
      commentMap[comment.id] = comment;
    });
    
    comments.forEach(comment => {
      if (comment.parent_id) {
        if (commentMap[comment.parent_id]) {
          commentMap[comment.parent_id].replies.push(comment);
        }
      } else {
        rootComments.push(comment);
      }
    });

    res.json({ comments: rootComments });
  } catch (error) {
    res.status(500).json({ error: '获取评论失败' });
  }
});

// 发表评论
app.post('/api/manholes/:id/comments', authMiddleware, (req, res) => {
  try {
    const { content, parent_id } = req.body;
    
    if (!content || !content.trim()) {
      return res.status(400).json({ error: '请输入评论内容' });
    }

    const commentId = uuidv4();
    db.prepare(`
      INSERT INTO comments (id, manhole_id, user_id, parent_id, content)
      VALUES (?, ?, ?, ?, ?)
    `).run(commentId, req.params.id, req.user.id, parent_id || null, content.trim());

    res.json({ success: true, id: commentId });
  } catch (error) {
    console.error('发表评论错误:', error);
    res.status(500).json({ error: '发表评论失败' });
  }
});

// 删除评论
app.delete('/api/comments/:id', authMiddleware, (req, res) => {
  try {
    const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
    
    if (!comment) {
      return res.status(404).json({ error: '评论不存在' });
    }
    
    if (comment.user_id !== req.user.id) {
      return res.status(403).json({ error: '无权删除此评论' });
    }

    db.prepare('DELETE FROM comments WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: '删除评论失败' });
  }
});

// ========== 统计API ==========

// 获取统计数据
app.get('/api/stats', (req, res) => {
  try {
    const totalManholes = db.prepare('SELECT COUNT(*) as count FROM manholes').get().count;
    const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    const totalComments = db.prepare('SELECT COUNT(*) as count FROM comments').get().count;
    
    // 最古老井盖TOP10
    const oldestManholes = db.prepare(`
      SELECT m.id, m.production_year, m.production_month, m.province, m.city, m.district, u.username
      FROM manholes m
      JOIN users u ON m.user_id = u.id
      ORDER BY m.production_year ASC, m.production_month ASC
      LIMIT 10
    `).all();

    // 按省份统计
    const provinceStats = db.prepare(`
      SELECT province, COUNT(*) as count 
      FROM manholes 
      GROUP BY province 
      ORDER BY count DESC
    `).all();

    res.json({
      totalManholes,
      totalUsers,
      totalComments,
      oldestManholes,
      provinceStats
    });
  } catch (error) {
    res.status(500).json({ error: '获取统计数据失败' });
  }
});

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`🚀 井盖英雄榜后端服务运行在 http://localhost:${PORT}`);
});
