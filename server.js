const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Конфигурация
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS 
  ? process.env.ALLOWED_ORIGINS.split(',') 
  : ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:*', 'https://*.ngrok-free.dev'];
const MAX_USERNAME_LENGTH = 30;
const MAX_MESSAGE_LENGTH = 5000;
const MESSAGE_RATE_LIMIT = 20; // сообщений в минуту
const MAX_CONNECTIONS = 1000;

// Пул аватаров
const avatarPool = ['👨', '👩', '👨‍💼', '👩‍💼', '👨‍💻', '👩‍💻', '🧑', '👤'];

// Rate limiting по пользователю
const messageRateLimits = new Map();

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      // Разрешаем любые ngrok origin
      if (!origin || 
          origin.includes('localhost') || 
          origin.includes('127.0.0.1') || 
          origin.includes('ngrok')) {
        console.log('✅ CORS разрешен для:', origin);
        callback(null, true);
      } else {
        console.log('❌ CORS запрещен для:', origin);
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ["GET", "POST"],
    credentials: true
  },
  maxHttpBufferSize: 1e6, // 1MB
  transports: ['websocket', 'polling']
});

// Статические файлы ПЕРЕД другими маршрутами
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, path) => {
    if (path.endsWith('.html')) {
      res.set('Content-Type', 'text/html; charset=utf-8');
    }
  }
}));

console.log('📁 Статические файлы обслуживаются из:', path.join(__dirname, 'public'));

// Хранилище пользователей
const users = new Map();     // username → socket.id
const sockets = new Map();   // socket.id → {username, avatar, joinedAt}
const socketConnections = new Map(); // socket.id → connection info
const userMessages = new Map(); // username → [messages]
const adminSessions = new Map(); // socket.id → {isAdmin: true, username: 'admin'}
const phoneNumbers = new Map(); // phoneNumber → {username, createdAt}
const otpCodes = new Map(); // phoneNumber → {code, expiresAt, attempts}
const blockedUsers = new Map(); // username → Set of blocked usernames
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin123';

// Middleware для логирования
const logEvent = (level, message, data = {}) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${level}] ${message}`, data);
};

// Утилита для валидации username
const validateUsername = (username) => {
  if (!username || typeof username !== 'string') return false;
  const trimmed = username.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_USERNAME_LENGTH && /^[a-zA-Z0-9_\u0400-\u04FF\s-]+$/.test(trimmed);
};

// Утилита для проверки rate limit
const checkRateLimit = (socketId, limit = MESSAGE_RATE_LIMIT) => {
  const now = Date.now();
  const key = `${socketId}_messages`;
  
  if (!messageRateLimits.has(key)) {
    messageRateLimits.set(key, []);
  }
  
  const timestamps = messageRateLimits.get(key).filter(ts => now - ts < 60000);
  
  if (timestamps.length >= limit) {
    return false;
  }
  
  timestamps.push(now);
  messageRateLimits.set(key, timestamps);
  return true;
};

// Очистка rate limit периодически
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of messageRateLimits.entries()) {
    const valid = timestamps.filter(ts => now - ts < 120000);
    if (valid.length === 0) {
      messageRateLimits.delete(key);
    } else {
      messageRateLimits.set(key, valid);
    }
  }
}, 60000);

io.on('connection', (socket) => {
  logEvent('INFO', 'Client connected', { socketId: socket.id, totalConnections: io.engine.clientsCount });

  // Проверка лимита соединений
  if (io.engine.clientsCount > MAX_CONNECTIONS) {
    logEvent('WARN', 'Max connections exceeded', { socketId: socket.id });
    socket.disconnect(true);
    return;
  }

  // ========== РЕГИСТРАЦИЯ И РЕГИСТРАЦИЯ ПО SMS ==========
  
  socket.on('send-otp', (data) => {
    try {
      const { phone } = data || {};
      
      // Валидация номера телефона
      if (!phone || typeof phone !== 'string' || phone.length < 10) {
        socket.emit('otp-error', { message: 'Некорректный номер телефона' });
        return;
      }
      
      // Проверка, не зарегистрирован ли уже этот номер
      if (phoneNumbers.has(phone)) {
        socket.emit('otp-error', { message: 'Этот номер телефона уже зарегистрирован' });
        return;
      }
      
      // Генерируем 6-значный OTP код
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + 10 * 60 * 1000; // 10 минут
      
      // Сохраняем OTP
      otpCodes.set(phone, { 
        code: otp, 
        expiresAt, 
        attempts: 0,
        socketId: socket.id
      });
      
      // КОНСОЛЬ СЕРВЕРА - показываем код для разработки
      console.log('\n' + '='.repeat(50));
      console.log('📱 КОД ПОДТВЕРЖДЕНИЯ ДЛЯ НОМЕРА: ' + phone);
      console.log('🔐 КОД: ' + otp);
      console.log('⏱️ Действителен 10 минут');
      console.log('='.repeat(50) + '\n');
      
      // Отправляем подтверждение клиенту
      socket.emit('otp-sent', { 
        message: 'Код отправлен. На сервере образец приватного использования, в боевой системе - реальное SMS.',
        phone: phone.slice(-4)  // Показываем только последние 4 цифры  
      });
      
      logEvent('INFO', 'OTP sent', { phone, socketId: socket.id });
    } catch (error) {
      logEvent('ERROR', 'send-otp error', { error: error.message });
      socket.emit('otp-error', { message: 'Ошибка при отправке кода' });
    }
  });
  
  socket.on('verify-otp', (data) => {
    try {
      const { phone, otp, username } = data || {};
      
      if (!phone || !otp || !username) {
        socket.emit('otp-error', { message: 'Отсутствуют необходимые данные' });
        return;
      }
      
      // Валидация username
      if (!validateUsername(username)) {
        socket.emit('otp-error', { message: 'Некорректное имя пользователя (1-30 символов)' });
        return;
      }
      
      // Провеяем, что пользователь не занят
      if (users.has(username)) {
        socket.emit('otp-error', { message: 'Это имя пользователя уже занято' });
        return;
      }
      
      // Проверяем наличие OTP кода
      if (!otpCodes.has(phone)) {
        socket.emit('otp-error', { message: 'Код не был отправлен или истёк' });
        return;
      }
      
      const otpData = otpCodes.get(phone);
      
      // Проверяем, не истёк ли кодifier
      if (Date.now() > otpData.expiresAt) {
        otpCodes.delete(phone);
        socket.emit('otp-error', { message: 'Код подтверждения истёк. Запросите новый' });
        return;
      }
      
      // Проверяем попытки
      if (otpData.attempts > 5) {
        otpCodes.delete(phone);
        socket.emit('otp-error', { message: 'Слишком много попыток. Запросите новый код' });
        return;
      }
      
      // Проверяем код
      if (otp !== otpData.code) {
        otpData.attempts++;
        socket.emit('otp-error', { message: `Неверный код. Осталось попыток: ${6 - otpData.attempts}` });
        logEvent('WARN', 'Invalid OTP', { phone, socketId: socket.id, attempts: otpData.attempts });
        return;
      }
      
      // ✅ КОД ВЕРНЫЙ - регистрируем пользователя
      const cleanUsername = username.trim();
      const avatar = avatarPool[Math.floor(Math.random() * avatarPool.length)];
      
      // Сохраняем номер телефона
      phoneNumbers.set(phone, {
        username: cleanUsername,
        createdAt: new Date().toISOString()
      });
      
      // Регистрируем пользователя
      users.set(cleanUsername, socket.id);
      sockets.set(socket.id, {
        username: cleanUsername,
        avatar,
        phone,
        joinedAt: new Date().toISOString()
      });
      socketConnections.set(socket.id, {
        socketId: socket.id,
        connectionTime: new Date().toISOString()
      });
      
      // Инициализируем хранилище сообщений
      if (!userMessages.has(cleanUsername)) {
        userMessages.set(cleanUsername, []);
      }
      
      // Удаляем использованный OTP
      otpCodes.delete(phone);
      
      // Отправляем успех
      socket.emit('registration-success', {
        username: cleanUsername,
        avatar,
        message: 'Вы успешно зарегистрировались!'
      });
      
      // Уведомляем остальных пользователей
      io.emit('user-joined', {
        username: cleanUsername,
        avatar,
        onlineCount: users.size
      });
      
      logEvent('INFO', 'User registered', { username: cleanUsername, phone, socketId: socket.id });
    } catch (error) {
      logEvent('ERROR', 'verify-otp error', { error: error.message });
      socket.emit('otp-error', { message: 'Ошибка при проверке кода' });
    }
  });

  socket.on('join', (data) => {
    try {
      const { username, avatar } = data || {};

      if (!validateUsername(username)) {
        socket.emit('join-error', { message: 'Некорректное имя пользователя (1-30 символов, латиница/кириллица)' });
        logEvent('WARN', 'Invalid username attempt', { socketId: socket.id, username });
        return;
      }

      const cleanUsername = username.trim();

      // Если имя уже занято другим сокетом — не пускаем
      if (users.has(cleanUsername) && users.get(cleanUsername) !== socket.id) {
        socket.emit('join-error', { message: 'Это имя уже занято' });
        logEvent('WARN', 'Username already taken', { socketId: socket.id, username: cleanUsername });
        return;
      }

      users.set(cleanUsername, socket.id);
      sockets.set(socket.id, { username: cleanUsername, avatar: avatar || '', joinedAt: Date.now() });
      socketConnections.set(socket.id, { joinedAt: Date.now(), role: 'user' });

      socket.emit('join-success', { username: cleanUsername });
      socket.emit('users', getOnlineUsers());
      socket.broadcast.emit('user-joined', { username: cleanUsername });
      socket.broadcast.emit('users', getOnlineUsers());

      logEvent('INFO', 'User joined', { socketId: socket.id, username: cleanUsername, onlineCount: users.size });
    } catch (err) {
      logEvent('ERROR', 'Error in join handler', { socketId: socket.id, error: err.message });
      socket.emit('join-error', { message: 'Ошибка при присоединении' });
    }
  });

  socket.on('message', (msg) => {
    try {
      const user = sockets.get(socket.id);
      if (!user) {
        socket.emit('message-error', { message: 'Вы не присоединились к чату' });
        return;
      }

      // Проверка rate limit
      if (!checkRateLimit(socket.id)) {
        socket.emit('message-error', { message: 'Слишком много сообщений. Подождите.' });
        logEvent('WARN', 'Rate limit exceeded', { socketId: socket.id, username: user.username });
        return;
      }

      // Валидация сообщения
      if (!msg || typeof msg.text !== 'string') {
        socket.emit('message-error', { message: 'Некорректное сообщение' });
        return;
      }

      const text = msg.text.trim();
      if (text.length === 0 || text.length > MAX_MESSAGE_LENGTH) {
        socket.emit('message-error', { message: `Сообщение должно быть 1-${MAX_MESSAGE_LENGTH} символов` });
        return;
      }

      const toUser = msg.to; // Получатель сообщения

      const fullMsg = {
        id: Date.now() + Math.random().toString(36).slice(2),
        username: user.username,
        avatar: user.avatar,
        text: text,
        time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        timestamp: Date.now(),
        toUser: toUser  // Кому отправлено
      };

      // Сохраняем сообщение в базу для админа
      if (!userMessages.has(user.username)) {
        userMessages.set(user.username, []);
      }
      userMessages.get(user.username).push(fullMsg);

      // Отправляем сообщение получателю
      if (toUser) {
        const recipientSocketId = users.get(toUser);
        if (recipientSocketId) {
          io.to(recipientSocketId).emit('message', fullMsg);
        }
      }

      // Отправляем себе
      socket.emit('message', fullMsg);
      
      // Отправляем админам
      for (const [adminSocketId, adminData] of adminSessions.entries()) {
        if (adminData.isAdmin) {
          io.to(adminSocketId).emit('admin-new-message', {
            username: user.username,
            message: { ...fullMsg, own: false }
          });
        }
      }
      
      logEvent('INFO', 'Message sent', { 
        from: user.username, 
        to: toUser, 
        socketId: socket.id, 
        msgLength: text.length 
      });
    } catch (err) {
      logEvent('ERROR', 'Error in message handler', { socketId: socket.id, error: err.message });
      socket.emit('message-error', { message: 'Ошибка при отправке сообщения' });
    }
  });

  // Смена профиля (имя и/или аватар)
  socket.on('update-profile', (data) => {
    try {
      const { newUsername, avatar } = data || {};
      const oldData = sockets.get(socket.id);
      
      if (!oldData) {
        socket.emit('profile-error', { message: 'Вы не присоединились к чату' });
        return;
      }

      const oldUsername = oldData.username;

      if (newUsername && newUsername !== oldUsername) {
        if (!validateUsername(newUsername)) {
          socket.emit('profile-error', { message: 'Некорректное новое имя пользователя' });
          return;
        }

        if (users.has(newUsername)) {
          socket.emit('profile-error', { message: 'Это имя уже занято' });
          return;
        }

        users.delete(oldUsername);
        users.set(newUsername, socket.id);
        sockets.set(socket.id, { username: newUsername, avatar: avatar || oldData.avatar, joinedAt: oldData.joinedAt });

        io.emit('user-updated', { oldUsername, newUsername, avatar: avatar || oldData.avatar });
        io.emit('users', getOnlineUsers());
        socket.emit('profile-updated', { username: newUsername, avatar: avatar || oldData.avatar });
        logEvent('INFO', 'User profile updated', { socketId: socket.id, oldUsername, newUsername });
      } else if (avatar) {
        sockets.set(socket.id, { ...oldData, avatar });
        io.emit('users', getOnlineUsers());
        socket.emit('profile-updated', { username: oldUsername, avatar });
        logEvent('DEBUG', 'User avatar updated', { socketId: socket.id, username: oldUsername });
      }
    } catch (err) {
      logEvent('ERROR', 'Error in update-profile handler', { socketId: socket.id, error: err.message });
      socket.emit('profile-error', { message: 'Ошибка при обновлении профиля' });
    }
  });

  // WebRTC signaling
  socket.on('call-signal', (payload) => {
    try {
      const { to, type, sdp, candidate, isVideo } = payload || {};
      
      if (!to || !type) {
        socket.emit('call-error', { message: 'Некорректные параметры сигнала' });
        return;
      }

      const targetSocketId = users.get(to);
      if (!targetSocketId) {
        socket.emit('call-error', { message: 'Пользователь не в сети' });
        logEvent('WARN', 'WebRTC signal: target not found', { socketId: socket.id, toUsername: to });
        return;
      }

      const senderInfo = sockets.get(socket.id);
      io.to(targetSocketId).emit('call-signal', {
        from: senderInfo?.username || 'Unknown',
        type,
        sdp,
        candidate,
        isVideo
      });

      logEvent('DEBUG', 'WebRTC signal sent', { socketId: socket.id, to, type });
    } catch (err) {
      logEvent('ERROR', 'Error in call-signal handler', { socketId: socket.id, error: err.message });
      socket.emit('call-error', { message: 'Ошибка при передаче сигнала' });
    }
  });

  socket.on('admin-login', (data) => {
    try {
      const { key } = data || {};
      if (key === ADMIN_KEY) {
        adminSessions.set(socket.id, { isAdmin: true, role: 'admin' });
        logEvent('INFO', '🔐 Admin logged in', { socketId: socket.id });
      } else {
        socket.emit('admin-error', { message: 'Неверный ключ админа' });
        logEvent('WARN', 'Admin login failed', { socketId: socket.id });
      }
    } catch (err) {
      logEvent('ERROR', 'Error in admin-login', { socketId: socket.id, error: err.message });
    }
  });

  socket.on('admin-search-user', (data) => {
    try {
      const { username } = data || {};
      const admin = adminSessions.get(socket.id);
      if (!admin || !admin.isAdmin) {
        socket.emit('admin-error', { message: 'Не авторизован' });
        return;
      }

      const targetSocketId = users.get(username);
      const userInfo = sockets.get(targetSocketId);

      if (!userInfo) {
        socket.emit('admin-search-result', { found: false, username });
        return;
      }

      socket.emit('admin-search-result', {
        found: true,
        username,
        userInfo: {
          avatar: userInfo.avatar,
          online: !!targetSocketId,
          joinedTime: new Date(userInfo.joinedAt).toLocaleString('ru-RU')
        }
      });

      logEvent('DEBUG', 'Admin searched user', { socketId: socket.id, searchFor: username, found: true });
    } catch (err) {
      logEvent('ERROR', 'Error in admin-search-user', { socketId: socket.id, error: err.message });
    }
  });

  socket.on('admin-get-messages', (data) => {
    try {
      const { username } = data || {};
      const admin = adminSessions.get(socket.id);
      if (!admin || !admin.isAdmin) {
        socket.emit('admin-error', { message: 'Не авторизован' });
        return;
      }

      const targetSocketId = users.get(username);
      const userInfo = sockets.get(targetSocketId);
      const messages = userMessages.get(username) || [];

      socket.emit('admin-user-messages', {
        username,
        messages: messages.map(m => ({
          text: m.text,
          time: m.time,
          timestamp: m.timestamp,
          own: false
        })),
        userInfo: userInfo ? {
          avatar: userInfo.avatar,
          online: !!targetSocketId,
          joinedTime: new Date(userInfo.joinedAt).toLocaleString('ru-RU')
        } : null
      });

      logEvent('DEBUG', 'Admin viewed messages', { socketId: socket.id, username, count: messages.length });
    } catch (err) {
      logEvent('ERROR', 'Error in admin-get-messages', { socketId: socket.id, error: err.message });
    }
  });

  socket.on('admin-clear-chat', (data) => {
    try {
      const { username } = data || {};
      const admin = adminSessions.get(socket.id);
      if (!admin || !admin.isAdmin) return;

      userMessages.set(username, []);
      socket.emit('admin-user-messages', { username, messages: [] });
      
      logEvent('INFO', '🧹 Admin cleared chat', { socketId: socket.id, username });
    } catch (err) {
      logEvent('ERROR', 'Error in admin-clear-chat', { socketId: socket.id, error: err.message });
    }
  });

  socket.on('admin-kick-user', (data) => {
    try {
      const { username } = data || {};
      const admin = adminSessions.get(socket.id);
      if (!admin || !admin.isAdmin) return;

      const targetSocketId = users.get(username);
      if (targetSocketId) {
        io.to(targetSocketId).emit('admin-kick', { message: 'Вы были отключены администратором' });
        io.engine.clientsCount; // Получить текущее соединение
        setTimeout(() => {
          io.engine.sockets.get(targetSocketId)?.disconnect(true);
        }, 100);
        logEvent('INFO', '🚫 Admin kicked user', { socketId: socket.id, username });
      }
    } catch (err) {
      logEvent('ERROR', 'Error in admin-kick-user', { socketId: socket.id, error: err.message });
    }
  });

  // ========== ПОЛУЧЕНИЕ СПИСКА ПОЛЬЗОВАТЕЛЕЙ ==========
  socket.on('get-users', (callback) => {
    try {
      const usersList = [];
      for (const [username, socketId] of users.entries()) {
        const userData = sockets.get(socketId);
        usersList.push({
          username,
          avatar: userData?.avatar || '👤',
          online: true,
          joinedAt: userData?.joinedAt
        });
      }

      const sorted = usersList.sort((a, b) => a.username.localeCompare(b.username));
      
      if (typeof callback === 'function') {
        callback(sorted);
      } else {
        socket.emit('users', sorted);
      }
    } catch (err) {
      logEvent('ERROR', 'Error in get-users', { socketId: socket.id, error: err.message });
    }
  });

  // ========== ЗАГРУЗКА СООБЩЕНИЙ ==========
  socket.on('load-messages', (data) => {
    try {
      const { username } = data || {};
      const currentUser = sockets.get(socket.id);
      
      if (!currentUser || !username) {
        socket.emit('messages-loaded', { messages: [] });
        return;
      }

      // Получаем сообщения из ОБЕИХ сторон (когда текущий отправлял и когда получал)
      const allMessages = [];
      allMessages.push(...(userMessages.get(currentUser.username) || []));
      allMessages.push(...(userMessages.get(username) || []));
      
      // Фильтруем только сообщения между текущим пользователем и выбранным
      const filtered = allMessages
        .filter(msg => 
          (msg.username === currentUser.username && msg.toUser === username) ||
          (msg.username === username && msg.toUser === currentUser.username)
        )
        .sort((a, b) => a.timestamp - b.timestamp);

      socket.emit('messages-loaded', { 
        messages: filtered,
        username,
        avatar: sockets.get(users.get(username))?.avatar || '👤'
      });

      logEvent('INFO', 'Messages loaded', { socketId: socket.id, username, count: filtered.length });
    } catch (err) {
      logEvent('ERROR', 'Error in load-messages', { socketId: socket.id, error: err.message });
      socket.emit('messages-loaded', { messages: [] });
    }
  });

  socket.on('disconnect', () => {
    try {
      const userData = sockets.get(socket.id);
      const adminData = adminSessions.get(socket.id);

      if (adminData?.isAdmin) {
        adminSessions.delete(socket.id);
        logEvent('INFO', '🔐 Admin disconnected', { socketId: socket.id });
      }

      if (userData) {
        users.delete(userData.username);
        sockets.delete(socket.id);
        socketConnections.delete(socket.id);
        messageRateLimits.delete(`${socket.id}_messages`);
        
        io.emit('user-left', { username: userData.username });
        io.emit('users', getOnlineUsers());
        
        logEvent('INFO', 'User disconnected', { socketId: socket.id, username: userData.username, onlineCount: users.size });
      }
    } catch (err) {
      logEvent('ERROR', 'Error in disconnect handler', { socketId: socket.id, error: err.message });
    }
  });

  // Обработчик ошибок
  socket.on('error', (error) => {
    logEvent('ERROR', 'Socket error', { socketId: socket.id, error: error.message || error });
  });
});

function getOnlineUsers() {
  const list = [];
  for (const [username, socketId] of users.entries()) {
    const data = sockets.get(socketId);
    if (data) {
      list.push({
        username,
        avatar: data.avatar,
        joinedAt: data.joinedAt
      });
    }
  }
  return list.sort((a, b) => a.username.localeCompare(b.username));
}

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  logEvent('INFO', 'Server started', { port: PORT, host: HOST, nodeEnv: process.env.NODE_ENV || 'development' });
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logEvent('INFO', 'SIGTERM received, shutting down gracefully');
  server.close(() => {
    logEvent('INFO', 'Server closed');
    process.exit(0);
  });
  
  // Force shutdown after 10 seconds
  setTimeout(() => {
    logEvent('ERROR', 'Forced shutdown');
    process.exit(1);
  }, 10000);
});

process.on('SIGINT', () => {
  logEvent('INFO', 'SIGINT received, shutting down gracefully');
  server.close(() => {
    logEvent('INFO', 'Server closed');
    process.exit(0);
  });
});

process.on('uncaughtException', (err) => {
  logEvent('ERROR', 'Uncaught Exception', { error: err.message, stack: err.stack });
});

process.on('unhandledRejection', (reason, promise) => {
  logEvent('ERROR', 'Unhandled Rejection', { reason });
});