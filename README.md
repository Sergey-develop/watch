# Watch Lab

[Открыть виртуальную примерку часов](https://sergey-develop.github.io/watch/)

В Chrome или Edge разрешите доступ к камере, покажите кисть целиком тыльной стороной к объективу и оставьте в кадре часть предплечья. Другой вариант — открыть фото или видео. Кадры обрабатываются в браузере и не отправляются на сервер.

MediaPipe Hand Landmarker оценивает положение одной кисти, Three.js отображает часы Mask Gold. Ширина запястья и перекрытие ремешка рассчитываются приближённо. Размер корпуса на экране не подходит для точных измерений.

## Запуск

GitHub Pages обслуживает каталог `docs` из ветки `main`. Статические файлы уже включают модель, библиотеки и WebAssembly. Для локального запуска нужен Node.js 18 или новее. В Windows откройте `Start.cmd` или выполните `node server.cjs` в корне проекта.

## Проверка

Для [автотеста](tests/verify.cjs) нужны Chrome, Node.js и тестовый кадр MediaPipe. Тест использует виртуальные источники видео.

```powershell
npm.cmd install --no-save --ignore-scripts playwright-core@1.56.1
Invoke-WebRequest -Uri https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg -OutFile pointing_up.jpg
node tests/verify.cjs pointing_up.jpg
```

[Сторонние компоненты и лицензии](docs/licenses/NOTICE.md)
