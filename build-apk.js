#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');

console.log('🚀 GlassMsg APK Builder\n');

// Проверяем наличие нужных файлов
const publicDir = path.join(__dirname, 'public');
const indexPath = path.join(publicDir, 'index.html');

if (!fs.existsSync(indexPath)) {
  console.error('❌ Ошибка: index.html не найден!');
  process.exit(1);
}

console.log('✅ index.html найден');

// Создаем конфиг для Cordova
const config = `<?xml version='1.0' encoding='utf-8'?>
<widget id="com.glassmsg.chat" version="1.0.0" xmlns="http://www.w3.org/ns/widgets" xmlns:cdv="http://cordova.apache.org/ns/1.0">
    <name>GlassMsg</name>
    <description>Real-time chat with audio/video calls</description>
    <author email="support@glassmsg.app" href="https://glassmsg.app">GlassMsg Team</author>
    <content src="index.html" />
    <access origin="*" />
    <allow-intent href="http://*/*" />
    <allow-intent href="https://*/*" />
    <allow-intent href="tel:*" />
    <platform name="android">
        <allow-intent href="market:*" />
        <icon src="res/icon.png" density="ldpi" />
        <preference name="Orientation" value="portrait" />
        <preference name="Fullscreen" value="true" />
    </platform>
    <platform name="ios">
        <allow-intent href="itms:*" />
        <allow-intent href="itms-apps:*" /> 
    </platform>
    <plugin name="cordova-plugin-device" spec="~2.1.0" />
    <plugin name="cordova-plugin-statusbar" spec="~2.4.3" />
    <plugin name="cordova-plugin-whitelist" spec="~1.3.4" />
</widget>
`;

// Сохраняем конфиг
const configPath = path.join(__dirname, 'config.xml');
fs.writeFileSync(configPath, config);
console.log('✅ config.xml создан');

// Инструкции по созданию APK
console.log(`
📋 Чтобы скомпилировать APK, выполните одну из команд:

─────────────────────────────────────────────────────────

🔵 ВАРИАНТ 1: Автоматический (облачная сборка) ⭐ РЕКОМЕНДУЕТСЯ

  npm install -g cordova
  cordova create build com.glassmsg.chat GlassMsg
  cd build
  cordova platform add android
  cordova build android

─────────────────────────────────────────────────────────

🟢 ВАРИАНТ 2: Через PhoneGap Build (онлайн)

  1. Перейти: https://build.phonegap.com/
  2. Загрузить папку 'public' как ZIP
  3. Выбрать платформу: Android
  4. Скачать готовый APK (5 минут)

─────────────────────────────────────────────────────────

🟡 ВАРИАНТ 3: Через Android Studio (если установлена)

  1. Открыть: android-studio
  2. Создать новый проект
  3. Выбрать "Add PhoneGap/Cordova project"
  4. Выбрать папку ${__dirname}
  5. Build → Build APK

─────────────────────────────────────────────────────────

⚡ БЫСТРЫЙ СПОСОБ (без сложных инструментов):

  npm install -g cordova-cli
  cordova create myapp com.glassmsg.chat GlassMsg
  cd myapp
  cordova platform add android --save
  xcopy ..\\public\\* www\\ /Y
  cordova build android

─────────────────────────────────────────────────────────

Готовый APK будет в папке:
📁 myapp/platforms/android/app/build/outputs/apk/debug/

Размер: примерно 50-80 MB

─────────────────────────────────────────────────────────
`);

console.log('ℹ️  Требования для локальной сборки:');
console.log('  - Node.js ✅');
console.log('  - Cordova: npm install -g cordova');
console.log('  - Java JDK 11: https://oracle.com/java');
console.log('  - Android SDK: https://developer.android.com/studio');
console.log('\n✨ Или используйте PhoneGap Build (облако) - там ничего не нужно!\n');

// Сохраняем информацию
const info = {
  created: new Date().toISOString(),
  appName: 'GlassMsg',
  packageId: 'com.glassmsg.chat',
  platform: 'android',
  publicDir: publicDir
};

fs.writeFileSync(
  path.join(__dirname, 'apk-build-info.json'),
  JSON.stringify(info, null, 2)
);

console.log('✅ Конфигурация готова! Начни сборку APK выбрав один из вариантов выше.');
