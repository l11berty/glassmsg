# 📦 Создание APK файла для GlassMsg

## Вариант 1: Быстрый способ через онлайн-сервис ⭐ (рекомендуется)

### Используйте Apache Cordova Build (облако)

1. **Перейдите на** [build.phonegap.com](https://build.phonegap.com/)
2. **Загрузите** файлы проекта (www папку)
3. **Выберите платформу**: Android
4. **Скачайте готовую** APK за несколько минут

### Или используйте другие сервисы:
- [Capacitor Cloud Build](https://capacitor.ionicframework.com/)
- [AppMySite](https://www.appmysite.com/) 
- [WebViewGold](https://www.webviewgold.com/)

---

## Вариант 2: Локальная сборка на Windows (сложнее)

### Требуемое ПО:
1. **Node.js** ✅ (уже установлен)
2. **Java JDK 11+** - [Скачать](https://www.oracle.com/java/technologies/javase-jdk11-downloads.html)
3. **Android SDK** - [Скачать](https://developer.android.com/studio)
4. **Gradle** - автоматическое установка из SDK

### Пошаговая инструкция:

```bash
# 1. Установить Cordova глобально
npm install -g cordova

# 2. Создать новый проект
cordova create glassmsg-app com.example.glassmsg GlassMsg

# 3. Перейти в папку
cd glassmsg-app

# 4. Добавить платформу Android
cordova platform add android

# 5. Скопировать наше приложение в www папку
# (заменить содержимое www на наш index.html и другие файлы)

# 6. Собрать APK Debug версию
cordova build android

# 7. Собрать APK Release версию (для продакшена)
cordova build android --release
```

### Где найти APK:
```
glassmsg-app/platforms/android/app/build/outputs/apk/debug/app-debug.apk
glassmsg-app/platforms/android/app/build/outputs/apk/release/app-release.apk
```

---

## Вариант 3: Использование Capacitor (современный способ)

```bash
# 1. Установить Capacitor
npm install -g @capacitor/cli

# 2. Создать проект
npx cap create

# 3. Добавить Android
npx cap add android

# 4. Собрать
npm run build
npx cap sync android

# 5. Открыть Android Studio
npx cap open android

# 6. Собрать APK через Android Studio
# Build → Build Bundle(s) / APK(s) → Build APK(s)
```

---

## 📋 config.xml пример для APK

Создайте файл `config.xml` в корне проекта:

```xml
<?xml version='1.0' encoding='utf-8'?>
<widget id="com.example.glassmsg" 
        version="1.0.0" 
        xmlns="http://www.w3.org/ns/widgets" 
        xmlns:cdv="http://cordova.apache.org/ns/1.0">
    <name>GlassMsg</name>
    <description>Real-time chat with audio/video calls</description>
    <author email="dev@example.com" href="https://example.com">Developer</author>
    
    <content src="index.html" />
    
    <access origin="*" />
    <allow-intent href="http://*/*" />
    <allow-intent href="https://*/*" />
    
    <platform name="android">
        <allow-intent href="market:*" />
        <preference name="Orientation" value="portrait" />
    </platform>
    
    <plugin name="cordova-plugin-device" spec="~2.1.0" />
    <plugin name="cordova-plugin-media" spec="~6.1.0" />
    <plugin name="cordova-plugin-camera" spec="~2.4.1" />
    <plugin name="cordova-plugin-geolocation" spec="~4.1.0" />
</widget>
```

---

## 🔐 Подпись APK для Google Play

Для публикации в Google Play нужна подписанная APK:

```bash
# 1. Создать keystore (один раз)
keytool -genkey -v -keystore glassmsg-key.keystore -keyalg RSA -keysize 2048 -validity 10000 -alias glassmsg

# 2. Подписать APK
jarsigner -verbose -sigalg SHA1withRSA -digestalg SHA1 \
  -keystore glassmsg-key.keystore \
  app-release-unsigned.apk glassmsg

# 3. Оптимизировать
zipalign -v 4 app-release-unsigned.apk app-release.apk
```

---

## ✅ Чек-лист перед расширением

- [ ] Протестирована версия на ПК/мобильном веб-браузере
- [ ] Все функции работают корректно
- [ ] Иконки приложения подготовлены (все размеры)
- [ ] Корректно установлены права в `config.xml`
- [ ] Версия приложения обновлена
- [ ] Тестирована на реальном устройстве

---

## 📚 Полезные ссылки

- [Cordova Docs](https://cordova.apache.org/docs/en/latest/)
- [Capacitor Docs](https://capacitorjs.com/docs)
- [Google Play Console](https://play.google.com/console)
- [Android Studio Download](https://developer.android.com/studio)
