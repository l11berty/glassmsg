# GlassMsg — Инструкция запуска

## Локально (для теста)

1. Установи Node.js: https://nodejs.org
2. Открой папку в терминале
3. Выполни:
   npm install
   node server.js
4. Открой браузер: http://localhost:3000

## Деплой на Railway (бесплатно, для всего мира)

1. Зарегистрируйся на https://railway.app (через GitHub)
2. Создай новый проект → "Deploy from GitHub repo"
3. Залей эту папку на GitHub (или используй Railway CLI)
4. Railway автоматически запустит сервер
5. Получи URL вида: https://glassmsg-xxxx.up.railway.app
6. Поделись ссылкой — люди заходят и общаются

## Railway CLI (быстрый способ)

npm install -g @railway/cli
railway login
railway init
railway up

Готово. Сервер работает 24/7.
