const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const DATA_DIR = path.join(__dirname, 'data');
const HTML_FILE = path.join(__dirname, 'index.html');

// 确保数据目录存在
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ========== 数据持久化 ==========
function readJSON(filename) {
  const fp = path.join(DATA_DIR, filename);
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJSON(filename, data) {
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2), 'utf8');
}

// ========== 访客计数器 ==========
function getVisitorData() {
  const today = new Date().toISOString().slice(0, 10); // "2026-06-27"
  let data = readJSON('visitors.json') || { date: today, count: 0, total: 0 };
  if (data.date !== today) {
    data = { date: today, count: 0, total: data.total || 0 };
  }
  return data;
}

function incrementVisitor(ip) {
  const data = getVisitorData();
  // 同一IP每天只算一次
  const ipFile = path.join(DATA_DIR, 'ips.json');
  let ips = {};
  try { ips = JSON.parse(fs.readFileSync(ipFile, 'utf8')); } catch (e) {}

  const today = data.date;
  const key = ip + '_' + today;
  if (!ips[key]) {
    ips[key] = true;
    data.count++;
    data.total++;
    writeJSON('visitors.json', data);
    writeJSON('ips.json', ips);
  }
  return data;
}

// ========== 排行榜 ==========
function getLeaderboard(game) {
  const data = readJSON('lb_' + game + '.json') || [];
  return data;
}

function addLeaderboardEntry(game, name, score) {
  const data = getLeaderboard(game);
  data.push({
    name: (name || '匿名玩家').slice(0, 12),
    score: parseInt(score) || 0,
    date: new Date().toISOString().slice(0, 10)
  });
  data.sort((a, b) => b.score - a.score);
  // 只保留前100条
  if (data.length > 100) data.length = 100;
  writeJSON('lb_' + game + '.json', data);
  return data;
}

// ========== MIME types ==========
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

// ========== HTTP Server ==========
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost:' + PORT);
  const method = req.method;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // === API: 访客计数 ===
  if (url.pathname === '/api/visitor' && method === 'GET') {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
    const data = incrementVisitor(ip);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ today: data.count, total: data.total, date: data.date }));
    return;
  }

  // === API: 获取排行榜 ===
  if (url.pathname === '/api/leaderboard/snake' && method === 'GET') {
    const lb = getLeaderboard('snake');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(lb.slice(0, 10)));
    return;
  }
  if (url.pathname === '/api/leaderboard/match3' && method === 'GET') {
    const lb = getLeaderboard('match3');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(lb.slice(0, 10)));
    return;
  }

  // === API: 提交分数 ===
  if (url.pathname === '/api/leaderboard/snake' && method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { name, score } = JSON.parse(body);
        const lb = addLeaderboardEntry('snake', name, score);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, top10: lb.slice(0, 10) }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }
  if (url.pathname === '/api/leaderboard/match3' && method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { name, score } = JSON.parse(body);
        const lb = addLeaderboardEntry('match3', name, score);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, top10: lb.slice(0, 10) }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // === API: 俄罗斯方块排行榜 ===
  if (url.pathname === '/api/leaderboard/tetris' && method === 'GET') {
    const lb = getLeaderboard('tetris');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(lb.slice(0, 10)));
    return;
  }
  if (url.pathname === '/api/leaderboard/tetris' && method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { name, score } = JSON.parse(body);
        const lb = addLeaderboardEntry('tetris', name, score);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, top10: lb.slice(0, 10) }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // === Static file serving ===
  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  filePath = path.join(__dirname, filePath);

  // security: prevent directory traversal
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(filePath);
  const mime = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
    } else {
      res.writeHead(200, { 'Content-Type': mime });
      res.end(data);
    }
  });
});

server.listen(PORT, () => {
  console.log('🎀 Hello Kitty 服务器已启动: http://localhost:' + PORT);
  console.log('📊 API 端点:');
  console.log('   GET  /api/visitor           - 获取访客计数');
  console.log('   GET  /api/leaderboard/snake  - 贪吃蛇排行榜');
  console.log('   POST /api/leaderboard/snake  - 提交蛇蛇分数');
  console.log('   GET  /api/leaderboard/match3  - 消消乐排行榜');
  console.log('   POST /api/leaderboard/match3  - 提交消消乐分数');
});
