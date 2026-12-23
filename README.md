<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/logo-1024-transparent-for-dark.png">
    <img src="logo/logo-1024-transparent-for-light.png" alt="SuperTimeout-JS logo: a tilted stopwatch with a pause sign" width="200" height="200">
  </picture>
</p>

<h1 align="center">SuperTimeout-JS</h1>
<p align="center"><strong>Timers with a pause button.</strong></p>

`setTimeout` and `setInterval` can't be paused. Super timers can:

```js
new SuperTimeout(explodeBomb, 5000);    // like setTimeout
new SuperInterval(spawnMonster, 2000);  // like setInterval

pauseAllSuperTimers();   // both timers stop
resumeAllSuperTimers();  // both go on with the time they had left
```

**[Try the timeout demo](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/supertimeout_example.html)** · **[Try the interval demo](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/superinterval_example.html)**

## Get started
Add this to your page:
```html
<script src="https://cdn.jsdelivr.net/gh/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS@v2.0.0/supertimeout.js"></script>
```
Or download [`supertimeout.js`](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/v2.0.0/supertimeout.js), put it next to your page, and add:
```html
<script src="supertimeout.js"></script>
```
Keep the [LICENSE](LICENSE) file with it when you publish your project.

## What else can it do?
**Control one timer:**
```js
const bomb = new SuperTimeout(explodeBomb, 5000);
bomb.pause();
bomb.resume();
bomb.remainingTime;  // milliseconds left
bomb.restart();      // back to 5 seconds
bomb.clear();        // defused
```

**Freeze only the enemies:**
```js
const enemies = new SuperTimerGroup("enemies");
enemies.add(new SuperInterval(spawnMonster, 2000));
enemies.pause();   // only these timers stop
enemies.resume();
```

## Good to know
* `supertimeout.js` pauses only super timers. Normal `setTimeout`s, music, videos and CSS animations keep going.
* Want to pause music, videos and CSS animations too? An optional add-on, `supertimeout-extras.js`, is coming in version 2.1.0. [See what it will do](README_IF_YOU_NEED_ALL_THE_DETAILS.md#the-browser-add-on).
* It's made to run in browsers as old as Chrome 96 and Firefox 115, and it has TypeScript types.
* It's free for individuals, schools, non-profits and organizations with fewer than 10 people. It's source-available, not open source; see [LICENSE](LICENSE).

**Want every detail?** Read [README_IF_YOU_NEED_ALL_THE_DETAILS.md](README_IF_YOU_NEED_ALL_THE_DETAILS.md).
