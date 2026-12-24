# Course Helper — Edge Extension

Auto-watch and auto-answer for online courses. A Manifest V3 browser extension for Microsoft Edge (Chromium), built for course pages that bury a video player inside nested iframes.

> 中文说明见 [docs/README.zh-CN.md](docs/README.zh-CN.md)

---

## What it does

| Area | Behaviour |
|---|---|
| Video | Starts playback, mutes, applies playback speed, closes overlays, moves to the next section when a section ends |
| In-video quizzes | Detects quiz overlays that pop up during playback, picks answers, submits, then resumes the video |
| Chapter tests | Detects chapter test / homework pages, fills every question, submits once, and handles the confirmation dialog |
| Reading | Marks scroll-based task points and advances to the next section |
| Panel | Draggable in-page panel with start / stop / scan / diagnose / restart and a profile link |

Everything is **manual-start**: nothing is clicked until you press **Start** on the floating panel, and the extension does not act on pages it does not recognise as course pages.

## Supported platforms

- Chaoxing (超星) `mooc1.chaoxing.com`, and `mooc-ans` deployments such as `jxpt.bpu.edu.cn`
- Generic pages that contain a `<video>` element plus a quiz container
- Exam and homework pages matched by structure rather than by domain

## Install (unpacked)

1. Open `edge://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked** and select this folder — the one containing `manifest.json`

To update, click **Reload** on the extension card, then refresh the course page.

## Model providers

Bring your own API key. Doubao (Volcengine Ark) is the default and works once a key is set.

| Provider | Base URL | Default model |
|---|---|---|
| Doubao (Ark) | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-seed-2-2-turbo-261215` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Qwen (DashScope) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi (Moonshot) | `https://api.moonshot.cn/v1` | `kimi-k3.1-pro` |
| Zhipu | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.3-flash` |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V4-Flash` |
| Hunyuan | `https://api.hunyuan.cloud.tencent.com/v1` | `hy4` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Custom | any OpenAI-compatible endpoint | — |

Keys are stored locally with `chrome.storage`. There is no backend, no telemetry, and no bundled key.

## Using it

1. Open a course page — the floating panel appears on recognised course pages
2. Press **Start** — playback and answering begin in that tab
3. Press **Stop** at any time; **Restart** reloads the page and re-arms

If the panel does not appear, press `Alt+A` to summon it.

**Diagnose** prints the structure of every frame into the panel log — page URL, number of `<video>` elements, number of iframes, detected questions, and which DOM markers matched. It is the fastest way to report a site that does not work.

## Project layout

```
manifest.json              MV3 manifest
background.js              service worker: menus, shortcuts, tab helpers
content/
  shared.js                shared state, logging, messaging
  dom.js                   DOM helpers, visibility, shadow roots
  video.js                 playback, mute, speed, overlay closing, next section
  quiz.js                  quiz detection, answering, submission
  ui.js                    floating panel
  main.js                  boot, command dispatch, tick loop
  font-decrypt.js          web-font decoding for obfuscated exam text
  vendor/font-libs.js      font parsing dependencies
pages/
  popup.html / .js         toolbar popup
  options.html / .js       settings: provider, key, video, answering, scope
  account.html / .js       profile page
icons/                     extension icons
assets/                    font lookup table
docs/                      privacy policy (GitHub Pages), Chinese README
tests/                     dependency-free test suite
```

Run the test suite with:

```
node tests/run.js
```

## Privacy

The extension reads page content only to locate videos and questions. Page text and screenshots are sent to the model endpoint **you** configure, using **your** key. Nothing is sent anywhere else. The full policy lives in `docs/index.html`.

## Permissions

| Permission | Why |
|---|---|
| `storage`, `unlimitedStorage` | Save settings, keys and per-site state locally |
| `tabs` | Open the settings and profile pages in a tab |
| `contextMenus` | Right-click entries for quick actions |
| Host permissions (`<all_urls>`) | Course sites are arbitrary; content scripts must run wherever a course page is opened |

## Disclaimer

A study aid, not a guarantee. Fully automatic submission may carry account risk on platforms that track answer timing or interaction traces. Whether and where to use it is your call.

## License

Personal use. No warranty.
