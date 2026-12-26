<p align="center"><img src="build/icon.png" width="120" alt=""></p>
<h1 align="center">Voice Flow</h1>
<p align="center">Speak, and your words are typed in any app, on Windows, Mac and Android.<br>English, Hindi and Telugu. Free, no account, no word limit.</p>

## Download

[![Download for Android](https://img.shields.io/badge/Android-Download_APK-e0602a?style=for-the-badge&logo=android&logoColor=white)](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Android.apk)
[![Download for Windows](https://img.shields.io/badge/Windows-Download_EXE-1d1c19?style=for-the-badge)](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Setup.exe)
[![Download for Mac, Apple chip](https://img.shields.io/badge/Mac_M1_or_later-Download-1d1c19?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-arm64.dmg)
[![Download for Mac, Intel](https://img.shields.io/badge/Mac_Intel-Download-1d1c19?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-x64.dmg)

| Your device | Download |
|---|---|
| **Windows** 10 or 11 (64-bit) | [**Voice-Flow-Setup.exe**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Setup.exe) |
| **Mac** with an Apple chip (M1 or later) | [**Voice-Flow-Mac-arm64.dmg**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-arm64.dmg) |
| **Mac** with an Intel chip | [**Voice-Flow-Mac-x64.dmg**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-x64.dmg) |
| **Android** 8 or later (64-bit, 4 GB of memory or more) | [**Voice-Flow-Android.apk**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Android.apk) |

> The Mac and Android versions are new. Please report anything that goes wrong.

Not sure which Mac you have? Open the Apple menu and choose **About This Mac**.

**English works right after installing, with nothing more to download.** Add only what you want, inside the app:

| Extra | Download |
|---|---|
| Telugu | 60 MB |
| Hindi | 60 MB |
| Translate to English | 121 MB |
| Fix my English grammar | 533 MB |
| Edit by voice (Windows and Mac) | 1.3 GB |
| More accurate English (Windows and Mac) | 661 MB |

Everything runs on your own device and works without internet once it is added.

New versions show up inside the app. One press updates it, usually less than 1 MB.

**On Windows**

![Voice Flow on Windows](docs/home.png)

**On a Mac**

![Voice Flow on a Mac](docs/mac.png)

**On Android**

| Calm until you need it | Waves while it listens | Typed at your cursor |
|---|---|---|
| ![The floating button at rest](docs/android-telugu-calm.png) | ![The floating button listening](docs/android-telugu-listening.png) | ![The typed text](docs/android-typed.png) |

## What it does

- **Types where your cursor is**, in any app.
- **Knows the language by itself.** English, Hindi and Telugu use the same shortcut.
- **Mixed speech.** Telugu or Hindi words appear in their own letters and English words in English: *ఈరోజు ఉదయం వర్షం పడే అవకాశం ఉంది but there is a chance of a cyclone.*
- **Translate to English.** Start with "Translate this to English", then speak in Telugu or Hindi. Only English is typed.
- **Fixes and polishes your English.** *Yesterday I go to the office and he don't gave me the file* becomes *Yesterday, I went to the office, and he didn't give me the file.*
- **Long speaking.** Press once, talk as long as you like, press again to finish.
- **Edit by voice** (Windows and Mac). Select text, hold the keys and say how to change it.
- **Dictionary, snippets and styles** for names, text you often repeat, and how formal each app should look.
- **Numbers as digits.** "One hundred and seventeen" becomes 117.
- **Ignores videos and music** playing on your computer while you speak.
- **Private.** Your voice is turned into text on your own computer and is never uploaded or saved.

| Settings | Style |
|---|---|
| ![Settings](docs/settings.png) | ![Style](docs/style.png) |
| **Dictionary** | **Snippets** |
| ![Dictionary](docs/dictionary.png) | ![Snippets](docs/snippets.png) |

## Shortcuts

You can change these in Settings by pressing the keys you want.

| | Windows | Mac |
|---|---|---|
| Hold to speak | Ctrl + Win | Control + Option |
| Long speaking | Alt + Win | Option + Command |
| Edit by voice | Ctrl + Alt + Win | Control + Option + Command |
| Cancel | Esc | Esc |

## Installing

Voice Flow is not signed with a paid developer certificate, so your computer shows a warning the first time.

**Windows**
1. Open `Voice-Flow-Setup.exe`.
2. If Windows shows "Windows protected your PC", choose **More info**, then **Run anyway**.

**Mac**
1. Open the `.dmg` file and drag **Voice Flow** into **Applications**.
2. Open Voice Flow from Applications. When the Mac says it can't check the app, choose **Done**.
3. Open **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**.
4. In Voice Flow, press **Allow** for the microphone and for typing into other apps.

**Android**
1. Open `Voice-Flow-Android.apk` on your phone. If asked, allow your browser to install apps.
2. Open Voice Flow, allow the microphone, and add Telugu or Hindi if you speak them.
3. Tap **Turn on**, find Voice Flow in the list and switch it on. This is what shows the floating button and types for you.
4. If the phone says **Restricted setting**: open the phone's **App info** for Voice Flow, tap the three dots at the top, choose **Allow restricted settings**, then do step 3 again.
5. Tap any text field, tap the button, speak, and tap it again.

## You need

**Windows and Mac:** about 1 GB of free disk space (more for the larger extras), 8 GB of memory (16 GB is better) and a microphone.

**Android:** Android 8 or later, 4 GB of memory and 500 MB of free space.

## Credits

Speech: [AI4Bharat IndicConformer](https://huggingface.co/ai4bharat) (MIT) and [NVIDIA Parakeet](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2) (CC BY 4.0). Translation: [AI4Bharat IndicTrans2](https://huggingface.co/ai4bharat/indictrans2-indic-en-dist-200M) (MIT). Text: Qwen3.5 (Apache 2.0). The recordings in `test/mac` are from Google's [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0), with silence added. See [THIRD-PARTY.txt](THIRD-PARTY.txt) for the rest.
