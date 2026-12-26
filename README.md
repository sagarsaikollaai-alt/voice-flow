<p align="center"><img src="build/icon.png" width="120" alt=""></p>
<h1 align="center">Voice Flow</h1>
<p align="center">Hold a key, speak, and your words are typed in any app.<br>English, Hindi and Telugu. Free, no account, no word limit.</p>

## Download

| Your computer | Download |
|---|---|
| **Windows** 10 or 11 (64-bit) | [**Voice-Flow-Setup.exe**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Setup.exe) |
| **Mac** with an Apple chip (M1 or later) | [**Voice-Flow-Mac-arm64.dmg**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-arm64.dmg) |
| **Mac** with an Intel chip | [**Voice-Flow-Mac-x64.dmg**](https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest/download/Voice-Flow-Mac-x64.dmg) |

> The Mac version is new. Please report anything that goes wrong.

Not sure which Mac you have? Open the Apple menu and choose **About This Mac**.

The first time it opens, Voice Flow downloads its speech models once (2.6 GB). After that it works without internet.

**On Windows**

![Voice Flow on Windows](docs/home.png)

**On a Mac**

![Voice Flow on a Mac](docs/mac.png)

## What it does

- **Types where your cursor is**, in any app.
- **Knows the language by itself.** English, Hindi and Telugu use the same shortcut.
- **Mixed speech.** Telugu or Hindi words appear in their own letters and English words in English: *ఈరోజు ఉదయం వర్షం పడే అవకాశం ఉంది but there is a chance of a cyclone.*
- **Long speaking.** Press once, talk as long as you like, press again to finish.
- **Edit by voice.** Select text, hold the keys and say how to change it.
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

## You need

About 4 GB of free disk space for setup, 8 GB of memory (16 GB is better) and a microphone.

## Credits

Speech: [AI4Bharat IndicConformer](https://huggingface.co/ai4bharat) (MIT) and [NVIDIA Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2) (CC BY 4.0). Text: Qwen3.5 (Apache 2.0). The recordings in `test/mac` are from Google's [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0), with silence added. See [THIRD-PARTY.txt](THIRD-PARTY.txt) for the rest.
