# Channel Point Wheel

<p>
<img src="https://img.shields.io/github/stars/mjp509/channel-point-wheel?style=for-the-badge&label=stars&color=f47ee4&labelColor=1d181d&logo=github" alt="stars">
<img src="https://img.shields.io/github/forks/mjp509/channel-point-wheel?style=for-the-badge&label=forks&color=f47ee4&labelColor=1d181d&logo=github" alt="forks">
<img src="https://img.shields.io/github/last-commit/mjp509/channel-point-wheel?style=for-the-badge&label=last%20commit&color=f47ee4&labelColor=1d181d" alt="last commit">
<img src="https://img.shields.io/github/license/mjp509/channel-point-wheel?style=for-the-badge&label=license&color=f47ee4&labelColor=1d181d" alt="license">
<img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmjp509%2Fmjp509%2Fmain%2Fprofile%2Fbadges%2Fchannel-point-wheel-views.json&style=for-the-badge&cacheSeconds=3600" alt="views">
<img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmjp509%2Fmjp509%2Fmain%2Fprofile%2Fbadges%2Fchannel-point-wheel-clones.json&style=for-the-badge&cacheSeconds=3600" alt="clones">
</p>
<p>
<img src="https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
<img src="https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express">
<img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
<img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5">
<img src="https://img.shields.io/badge/CSS-663399?style=for-the-badge&logo=css&logoColor=white" alt="CSS">
<img src="https://img.shields.io/badge/Lua-000080?style=for-the-badge&logo=lua&logoColor=white" alt="Lua">
<img src="https://img.shields.io/badge/Twitch%20EventSub-9146FF?style=for-the-badge&logo=twitch&logoColor=white" alt="Twitch EventSub">
<img src="https://img.shields.io/badge/OBS%20Studio-302E31?style=for-the-badge&logo=obsstudio&logoColor=white" alt="OBS Studio">
<img src="https://img.shields.io/badge/7TV-29B6F6?style=for-the-badge" alt="7TV">
</p>

*Take it, use it, just make it your own.*

![A viewer redeems Spin the Wheel, the wheel lands on VIP, and chat says they won](screenshot.png)

A channel point wheel for your Twitch stream. A viewer redeems the reward, a wheel spins on screen in OBS, and they either **win VIP** or get **timed out**. You pick the odds, the timeout length and what it says in chat.

- Setup takes about 5 minutes, all from a simple page in your browser. No coding.
- Logs in with Twitch's own login: no passwords, no third-party token websites.
- Creates its own channel point reward, and refunds the points if something goes wrong.
- Spins line up one after another, so nobody's spin gets lost.
- Mods and you can spin for fun without being timed out.
- Put your channel's 7TV emotes on the wheel by pasting their links.

## What you need

- A PC with OBS (Windows, Mac or Linux)
- Twitch **Affiliate or Partner**, because channel points need it
- [Node.js](https://nodejs.org) (the **LTS** version). It's free; the installer's defaults are fine.

## Setup

1. **Download** this project: click the green **Code** button, then **Download ZIP**. Unzip it somewhere it can stay, e.g. `Documents\TwitchWheel`.
2. **Start it**
   - Windows: double-click **`start-wheel.bat`**. The first time, it installs what it needs (about a minute).
   - Mac or Linux: open a terminal in the folder and run `npm install` once, then `npm start`.
3. **The setup page opens in your browser** at <http://localhost:3000/dashboard>. Follow its four steps:
   1. **Make a Twitch app** at the [Twitch developer console](https://dev.twitch.tv/console/apps/create): any name, OAuth Redirect URL `https://localhost`, category *Application Integration*, Client Type **Public**. Paste its Client ID into the page.
   2. **Connect your channel.** Click Connect, then enter the code it shows at twitch.tv/activate.
   3. **Pick the reward.** Let the wheel create "Spin the Wheel", or choose one you already have.
   4. **Add it to OBS.** Add a **Browser** source with the URL `http://localhost:3000`, width **800**, height **800**. Use the test buttons to check it shows up.

Done. The wheel stays invisible until someone redeems the reward.

## Start it automatically with OBS (Windows)

In OBS: **Tools → Scripts → +** and pick **`obs-wheel-autostart.lua`** from the wheel's folder. From then on the wheel starts when OBS opens and stops when OBS closes.

To start or stop it by hand, use `start-wheel.bat` and `stop-wheel.bat`.

## Settings

Change these any time on the setup page, under **Settings**:

| Setting | Default |
|---|---|
| Chance to win VIP | 5% |
| Timeout length | 75 seconds |
| Spin time | 14 seconds |
| Reward name, cost and cooldown | Spin the Wheel, 5,000 points, no cooldown |
| Labels on the wheel | VIP / BAN |
| Wheel outline colour | Gold (colour picker) |
| Chat messages for a win, a loss, a mod spinning, or a failure | Plain defaults. Use `{user}` for the viewer's name and `{seconds}` for the timeout length. |

Settings are saved in `settings.json` in the wheel's folder.

## Make it yours

**Use 7TV emotes:** on the setup page under **Settings**, paste a [7TV](https://7tv.app/emotes) emote link (like `https://7tv.app/emotes/...`) for the pointer, the picture on the VIP slice or the wheel background. The wheel loads them straight from 7TV. Emotes belong to whoever made them, so only use ones you're OK showing on stream.

Or swap the files in `public/assets/` for your own, keeping the same names:

| File | What it is |
|---|---|
| `Lose.webp` | Wheel background |
| `Win.png` | Picture on the VIP slice |
| `Pointer.png` | Pointer in the middle |
| `win.wav` | Sound on a win |
| `lose.wav` | Sound on a loss |

The browser tab icon is `public/favicon.png` and `public/favicon.ico`. Swap those for your own too.

The included ones are plain placeholders (solid colours and simple tones) made for this project, so they're covered by the MIT license like everything else. If you swap in your own, use images and sounds you have the rights to.

## How it works

- Spins come in through Twitch EventSub, so the reward works with or without "Require viewer to enter text".
- Each spin plays on the overlay. Once the wheel stops, the result is applied: VIP for a win, a timeout for a loss. Then a chat message is posted.
- If more people redeem at once, their spins wait in line.
- You (the broadcaster) and your mods can't be timed out or made VIP, so the wheel says so in chat instead.
- If the wheel created the reward, failed spins get their points refunded and successful ones are marked done. Twitch only allows that for rewards an app made itself.

## Security and privacy

- **Twitch's own login.** You approve the wheel on twitch.tv. It never sees your password, and there's no token to copy from a third-party website.
- **Only the permissions it needs.** Manage its reward, time people out, give VIP, see who your mods are, and post in your chat.
- **Your login stays on your PC,** in `.tokens.json` in the wheel's folder. It renews itself, and is never uploaded anywhere. `settings.json` and `.tokens.json` are excluded from git, so they can't be committed by accident.
- **Only reachable from your own PC.** The wheel's local page doesn't listen on your network, and it ignores requests that don't come from its own setup page, so other websites can't trigger anything.
- **To remove access,** click **Disconnect** on the setup page, or go to twitch.tv → Settings → Connections.

## Troubleshooting

- **"Twitch refused the login"** – the Twitch app's Client Type has to be **Public**. It can't be changed later, so make a new app if it isn't.
- **"Can't create the reward"** – channel points need Affiliate or Partner. If you already have a reward with that name, pick it from the list instead.
- **The wheel doesn't show in OBS** – check the Browser source URL is `http://localhost:3000` and the wheel is running, then press **Test a win** on the setup page.
- **"Port 3000 is already in use"** – the wheel is probably already running. Or change `"port"` in `settings.json` (and in your OBS URL).
- **Anything else** – look in `wheel.log` in the wheel's folder (Windows), or the terminal window.

## Updating

Download the new version and copy your `settings.json`, `.tokens.json` and any custom assets into it. If you cloned with git, `git pull` keeps them, since they're never part of the repo.

## Credits

Inspired by the channel point wheel BoCentury made for Dizzy's stream. Built from scratch, not affiliated with either of them.

## License

[MIT](LICENSE). Use it, change it, share it.

The one exception is the tab icon (`public/favicon.png` and `public/favicon.ico`): it's a picture of itsmotch and isn't covered by the MIT license. Swap in your own if you share your version.

Not affiliated with or endorsed by Twitch. Twitch is a trademark of Twitch Interactive, Inc.
