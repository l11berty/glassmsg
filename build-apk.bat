@echo off
REM GlassMsg Quick APK Builder for Windows
REM최простой способ создать APK

echo.
echo 🚀 GlassMsg APK Quick Build
echo ================================
echo.

REM Проверяем наличие Node.js
node -v >nul 2>&1
if errorlevel 1 (
    echo ❌ Node.js не установлен!
    echo 📥 Скачайте с https://nodejs.org/
    pause
    exit /b 1
)

echo ✅ Node.js найден

REM Проверяем Cordova
cordova -v >nul 2>&1
if errorlevel 1 (
    echo.
    echo 📦 Установку Cordova...
    call npm install -g cordova
)

echo ✅ Cordova найден

REM Создаем проект
echo.
echo 📁 Создание Cordova проекта...
cd /d "%TEMP%"
if exist glassmsg-apk (
    rmdir /s /q glassmsg-apk
)
call cordova create glassmsg-apk com.glassmsg.chat GlassMsg

cd glassmsg-apk

echo.
echo 🔧 Добавление платформы Android...
call cordova platform add android >nul 2>&1

echo.
echo 📋 Копирование файлов приложения...
REM Копируем наши файлы
xcopy "%~dp0public\*" "www\" /Y /E >nul 2>&1

echo.
echo 🔨 Компиляция APK...
call cordova build android

echo.
echo ✅ Готово!
echo.
echo 📁 APK находится в: %TEMP%\glassmsg-apk\platforms\android\app\build\outputs\apk\debug\app-debug.apk
echo.
echo 💾 Скопировав его с рабочий стол для удобства...

if not exist "%USERPROFILE%\Desktop\GlassMsg.apk" (
    copy "%TEMP%\glassmsg-apk\platforms\android\app\build\outputs\apk\debug\app-debug.apk" "%USERPROFILE%\Desktop\GlassMsg.apk"
    echo ✅ APK скопирован на рабочий стол!
)

echo.
echo 📱 Теперь перенесите GlassMsg.apk на телефон и установите!
echo.
pause
