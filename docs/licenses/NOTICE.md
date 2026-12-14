# Компоненты локальной сборки

- Onest Variable, [SIL Open Font License 1.1](Onest.txt).
- Изображения, логотип, рисунки и контуры надписей Denistina взяты из пользовательского макета «Чайкин / книга» для внутреннего прототипа.

- Three.js 0.180.0, включая GLTFLoader, BufferGeometryUtils и RoomEnvironment. [Исходники](https://github.com/mrdoob/three/tree/r180), [MIT](THREE.txt).
- MediaPipe Tasks Vision 0.10.32, Google / The MediaPipe Authors. Файл vision.js является копией vision_bundle.cjs. В каталоге wasm лежат реализации с SIMD и без SIMD. [Пакет](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.32), [Apache 2.0](Apache-2.0.txt).
- Google [Hand Landmarker FP16, версия 1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task). SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`. [Описание модели](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker).
- watch.glb подготовлен из предоставленного Mask_Gold_FBX.fbx для внутреннего исследования. Геометрия исходного изделия не относится к лицензиям библиотек.
- В поставку не входят SDK и модели WANNA, тестовые фотографии Google, Blender, Chrome и Playwright.
