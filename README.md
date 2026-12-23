# PosturePacer

A free, non-commercial, GPLv3 open-source **low-gravity, posture-paced workout timer, training log, and slow-breathing relaxation pacer** for web and Android — built for easing into or pacing exercise across lying, reclined, seated, and upright postures.

- **Web app:** https://posturepacer.vercel.app/
- **Privacy policy & terms:** [privacy.html](privacy.html)
- **License:** [GNU GPLv3](LICENSE) (third-party notices in [`js/vendor/THIRD_PARTY_LICENSES.txt`](js/vendor/THIRD_PARTY_LICENSES.txt))
- **Copyright:** Copyright (C) 2026 PosturePacer. This program comes with ABSOLUTELY NO WARRANTY; it is free software under GPLv3.
- **Audio:** the guided breathing voice audio is synthesized via the official Microsoft Azure AI Speech API (`sv-SE-SofieNeural` and `en-US-LolaMultilingualNeural`), and ambient breathing sound cues (`assets/audio/breathing/cues/`) are generated with [elevenlabs.io](https://elevenlabs.io) (non-commercial).
- **Not affiliated** with CHOP, the Utah ADaPT team or any clinic; programs are inspired by publicly available material.

## Important Notice

- **Wellness & timer tool only — not a medical device.** PosturePacer is not CE-marked, FDA-cleared, or intended to diagnose, treat, cure, mitigate, or prevent any disease or medical condition. It provides no medical advice.
- **Independent project:** PosturePacer includes optional schedule templates inspired by the publicly published CHOP/Modified Dallas schedule and Utah ADaPT posture steps alongside general strength, slow breathing, and custom workouts, and has **no affiliation with or endorsement from** Children's Hospital of Philadelphia (CHOP) or University of Utah / Intermountain Health.
- **Consult a clinician:** Always check with a physician or physiotherapist before starting any exercise program (especially if you have cardiovascular conditions, orthostatic symptoms, PEM/ME/CFS, or take medications affecting heart rate or blood pressure). Stop immediately and seek medical care if you experience chest pain, fainting/pre-syncope, severe dizziness, or abnormal shortness of breath.

## Privacy-First Architecture

- **100% local-first:** All workout logs, heart-rate sessions, breathing logs, and settings stay on your device (`localStorage`, plus a local private mirror on Android with cloud backup and device-to-device transfer disabled).
- **No accounts, no analytics, no ads, no third-party CDNs:** React, Babel, and Tailwind are self-hosted in `js/vendor/`.
- **Optional Bluetooth HR & BYOK Gemini:** Bluetooth heart-rate straps are read locally on your device. Optional AI workout import/illustration uses your own Google Gemini API key with explicit in-app privacy confirmation.

## Auditing the Code (Including with AI)

Anyone is welcome to inspect the source code to verify privacy, security, or how the CHOP/ADaPT logic works. Note that standard chat AIs usually cannot browse individual sub-pages on GitHub from a repo URL alone. To run a full code-level review with an AI assistant:

- Click **Code → Download ZIP** on GitHub and upload the ZIP to your AI assistant (or use an AI's built-in GitHub repository import), or
- Clone the repository locally and inspect it with a coding assistant or editor.

## Running Locally

Because the app uses self-hosted Babel Standalone for `.jsx` files, serve the root directory over HTTP:

```bash
npx serve .
```

Run the dependency-free Node test suite:

```bash
node tests/chop.test.js
node tests/adapt.test.js
node tests/pots.test.js
node tests/hr.test.js
node tests/backup.test.js
node tests/i18n.test.js
node tests/recovery.test.js
node tests/breathing.test.js
node tests/cardio-notifications.test.js
```
