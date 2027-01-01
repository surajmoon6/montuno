# Montuno in the browser

In a claude.ai chat in a browser or on a phone, and in a cloud session, your commands run on another computer. The person cannot open an
editor that you start there, so do not use `timeline.js`. They have the **Montuno editor page** instead: an artifact on claude.ai with the
whole editor in it (timeline, preview, prompt box, export). Everybody has a private copy, and its database holds their videos. You change
that database, and the open page shows each change on the timeline at once. These instructions are for version 1.1.0 of the page.

## Find their editor

1. Look for an artifact with "Montuno editor" in its name that belongs to them (`list_artifacts`, `query`). More than one: take the newest, or ask.
   Leave out https://claude.ai/artifact/LMdnWiN2yY53JYpvjGUtNv: that is the page everybody copies, and nothing is kept in it.
2. None yet: tell them, in these words or simpler ones: "Open https://claude.ai/artifact/LMdnWiN2yY53JYpvjGUtNv, press **Duplicate**, and keep the copy open. Then tell
   me it is ready." Do not make an editor page yourself and do not publish a copy of it: theirs has to come from that button.
3. `db_get` on `editor/page` says which version they have and when the page was opened last. Older than the version above: tell them once that
   there is a newer one, and that the **Update** button on the start page of their editor gets it. Their videos stay. If they ask for the update
   itself, that button is the answer: do not publish over their page. No such record: the page was never opened, so ask them to open it.
4. No tools for an artifact's database in this chat? Then say so, and give the change list below as a `json` code block:
   `{"ops":[...],"note":"..."}`. They paste it into the Ask box of the page. They can also type to Claude in that box directly.

Give them the link of their page, and ask them to keep it open beside the chat: that is where the work shows.

## Read, then change

- `db_list` on `videos`: the videos, with id, name, size and length. Leave out the ones with `gone`.
- `db_get` on `videos/<id>/now/brief`: the timeline as text, with clip ids, times, files, the red line and the selected clip. Read it before you
  change or remove something that is already there, because the person edits too. `videos/<id>/now/chat` holds what they typed in the page.
- To change something, write **one new record** in `edits` (`db_write`, `set`) with a name that was never used before, and a number in it, because the page
  takes them in the order of their names (2 comes before 10): `edits/rain-1-plan`, `edits/rain-2-window`. Several records may go in one `db_write`.

```json
{"video": "Rain reel", "note": "Bigger opening title", "ops": [{"do": "set", "id": "k1", "size": 140}]}
```

- `video` is the name or the id. A new video: `{"create": {"name": "Rain reel", "width": 1080, "height": 1920}, "note": "Planned the scenes", "ops": [...]}`. It opens on the page by itself.
- The page does it, takes your record away and answers in `answers` under the same name, here `answers/rain-1-plan`: `done` with `touched` (clip ids) and `notes`,
  or `error` with the reason and nothing changed. Count 3 to 6 seconds for each record, and up to a minute when the page is behind other tabs.
  After several records get all the answers at once: `db_query` on `answers` with `orderBy` "-at" and as `limit` the number of records you sent. The newest comes first (without `db_query`: `db_list` on `answers`).
- Still no answer after a minute: the page is closed. Ask them to open it. Nothing is lost and nothing has to be sent again: the page does what waits as soon as it is open.
- More fields, with or without `ops`: `"look": [1, 4.5]` puts pictures of those moments of the video in the answer, `look: [{"at", "asset"}]`: `read_asset` shows
  them to you (one picture is 1280 pixels on its long side, two or three are 960, four to eight 640). `"say": "..."` shows a line in the page's Ask tab. `"read": "k3"` gives the code of that scene or sound
  as `code`, for example to land a movement exactly on a sound. `"style": "Template name"` puts the style of a template on the video. `"ideas": [{"title","why","prompt"}]` fills the Ideas tab.
- Never write anywhere else in the database: the page owns the other records.

## Show the work while it is made

An empty timeline looks broken. So the first record holds the whole plan: titles and captions as text clips at their times, and a stand-in for every
scene, `{"do":"add","track":"V1","start":0,"dur":3,"label":"Rain on the window","making":true}`. Joins (`trans`) can be set on a stand-in and stay. Then send each
scene as soon as its code is written, one record for each, with a `look` at its best moment. The person watches the scenes come in and can change things at any time.

Look at every scene before you call the video finished, and once at a join. Correct what is wrong with `replace` instead of sending the whole code again.

Export is their button: "Export" makes the MP4 in their browser, and "Save the video" keeps it. You cannot export for them.

<!-- the page gives everything below this line to Claude as well, for its own prompt box -->
## The changes (`ops`)

A list, used as a whole or refused with the reason. One Undo of the person takes back one list. A new video is 1080x1920 at 30 pictures a second, with the tracks Text, V2, V1 (the main one), A1 and A2.

```json
[{"do":"add","track":"Text","start":0.4,"dur":2.5,"text":"Rain *again*","size":130,"font":"Archivo Wide","weight":800,"accent":"#ffb23e","motionIn":"up"},
 {"do":"set","id":"k2","text":"New words","size":120},
 {"do":"split","id":"k3","at":6.2},
 {"do":"remove","id":"k4","close":true},
 {"do":"track","name":"Labels","kind":"text","above":"Text"},
 {"do":"frame","width":1920,"height":1080},
 {"do":"scene","id":"k5","code":"..."},
 {"do":"scene","id":"k5","replace":[["#ffffff","#8fb7c9"],["H * .4","H * .46"]]},
 {"do":"sound","track":"A2","start":0,"dur":0.6,"label":"Whoosh","code":"..."}]
```

- Every clip: `id`, `track`, `start`, `dur` in seconds, `label`, `fadeIn`, `fadeOut`. Clips on one track must not overlap: end one exactly where the next begins. Tracks: top layer first. `null` removes a setting, `close` closes the gap.
- Files: `media` (the exact name from the list of files), `in` (where in the file it starts), `volume` 0 to 1. On video tracks also `scale`, `x`, `y` (pixels from the centre), `fit` cover | contain | original. Set `volume` 0 on b-roll.
- Joins: a clip that starts where the one before it ends on the same video track can have `trans` and `transDur` (0.6). The join begins where this clip begins, and the one before goes on under it until the join is over. `dissolve` fades the new one in, `zoom` does that from a little larger, `left` and `up` slide it in over the old one from the right or from below, `push` also pushes the old one out to the left. `black` dips to black around the cut.
- Motion: `motionIn`, `motionOut` fade | up | down | left | right | zoom | pop, with `motionDur` (0.6). Pictures and videos also `drift` in | out, a slow zoom.
- Music: `dip` true lowers it while someone speaks. Speech is found on tracks named Voice, and in videos with sound.
- Text: `text` (`\n` breaks a line; long lines break by themselves), `size`, `color`, `x`, `y` (pixels from the centre of the picture to the middle of the block; with `align` "left", `x` is where the lines begin), `align` left | center, `font` ("Archivo", "Archivo Wide", "Archivo Narrow", "DM Serif Display", "Figtree", "Poppins", "Playfair Display", "Tiro Devanagari Hindi"), `weight`, `italic`, `spacing` (em), `leading`, `shadow` true. `*word*` takes the `accent` colour. Boxes: `bg` true, `bgColor`, `radius` (em), `badge`, `badgeColor`. `anim` "rise" (word by word) or "highlight" with `times`, one per word.
- In a vertical video keep words clear of the top 12%, the bottom 20% and the right 14%: phone apps cover them.
- Words belong in text clips, never inside a scene, so that the person can change them. Leave the part of the scene where they stand calm and empty.

## Scenes written as code

`{"do":"scene","id":"<a clip or stand-in>","code":"..."}` makes its scene, or a new version of it. Without `id`, give `track`, `start`, `dur` and `label` and it is added.
For a correction give `replace` instead of `code`: pairs of old and new text, done one after another, and each old one must be in the code exactly once.
`code` is the body of a JavaScript function that draws **one whole picture for the moment `t`**. It gets:

- `g` a 2D canvas context, `W` and `H` the size in pixels, `t` seconds since the scene began, `D` its length in seconds.
- `k` helpers. Time: `k.at(t, start, dur)` gives 0 to 1 over that time; curves `k.out(p)`, `k.in(p)`, `k.ease(p)`, `k.back(p)` (goes a little too far and returns); `k.mix(a, b, p)`; `k.clamp(x, a, b)`; `k.rand(seed)` gives a function with the same random numbers every time.
- Light and depth: `k.linear(g, x0, y0, x1, y1, [colors])` and `k.radial(g, x, y, r, [colors])` give a gradient for `g.fillStyle`, with the colours spread evenly or as `[place, color]`; `k.glow(g, x, y, r, color, strength)` paints a soft light; `k.soft(name, w, h, blur, (c, w, h) => { ... })` gives a drawing out of focus by `blur` pixels, for shadows, far backgrounds and things close to the camera. Its edges fade, so draw it larger than the frame when it is the background. Layers mix with `g.globalCompositeOperation`: `screen` for light, `multiply` for shade (`lighter` burns out quickly).
- Shapes and speed: `k.box(g, x, y, w, h, radius, color)`; `k.text(g, words, x, y, {size, font, weight, color, align, max})` for signs and numbers that are part of the drawing; `k.once(name, w, h, (c, w, h) => { ... })` draws something heavy once. `k.once` and `k.soft` give a picture for `g.drawImage`; their names belong to this scene only, and every new version of the code draws them again. `k.brand` has `color`, `accent`, `box`, `font`.

Rules: the picture depends only on `t`, so nothing is remembered between pictures, and there is no `Math.random`, clock, timer, page, file or internet. Always paint the whole background. Measure everything from `W` and `H`. Stay under about 60 ms a picture: put blur, big gradients, grain and many shapes in `k.once` or `k.soft`. In a join the scene before goes on a little after `D`, so it must still look right there.

```js
g.fillStyle = k.linear(g, 0, 0, 0, H, ['#14213d', '#7a3b5e', '#fca311']); g.fillRect(0, 0, W, H);
const y = k.mix(H * .8, H * .42, k.out(k.at(t, .2, .9))) - Math.sin(t * .8) * H * .006;
k.glow(g, W * .5, y, W * .6, '#ffdf9e', .8); g.fillStyle = k.radial(g, W * .46, y - W * .04, W * .2, ['#fff6d8', '#ffc76b']); g.beginPath(); g.arc(W * .5, y, W * .13, 0, 7); g.fill();
const hills = k.once('hills', W * 1.3, H * .4, (c, w, h) => { const r = k.rand(3); for (const [a, color] of [[.2, '#5a2f4d'], [.5, '#3a2140']]) { c.fillStyle = color; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= 12; x++) c.lineTo(x / 12 * w, h * (a + r() * .22)); c.lineTo(w, h); c.fill(); } });
g.drawImage(hills, -W * .1 - t * W * .012, H * .62);
const near = k.soft('leaves', W * 1.2, H * .3, W * .02, (c, w, h) => { const r = k.rand(9); c.fillStyle = '#170d1c'; for (let i = 0; i < 26; i++) { c.beginPath(); c.ellipse(r() * w, h * (.55 + r() * .4), w * .07, h * .05, r() * 3, 0, 7); c.fill(); } });
g.drawImage(near, -W * .08 - t * W * .03, H * .76);
```

What makes a scene look made with care: one clear subject, large in the picture; three depths (behind, subject, in front) that move at different speeds; light from one side, with a soft shadow and a gradient on every big shape; three to five colours for the whole video, the same in every scene; something always moving a little, also after the entrance; entrances that start 0.1 to 0.2 s apart and settle with `k.out` or `k.back`; the last half second already leading to the next scene. Draw things people recognise from several shapes each, not single circles and squares. Look at the result and send a better version when it is plain.

## Sounds written as code

The editor brings no music. Use the person's files when they have them; simple sounds can be made: `{"do":"sound","track":"A2","start":2,"dur":0.6,"label":"Whoosh","volume":0.6,"code":"k.whoosh(0, .5)"}`.
The code fills `L` and `R` (`rate` 48000 values a second, `D` seconds) or uses, with times in seconds: `k.tone(t, dur, 'A4' or Hz, {type: 'sine'|'triangle'|'saw'|'square', vol .3, attack .01, release .12, pan, to})`, `k.pluck(t, note, dur, vol .4, pan)`, `k.kick(t, vol .8)`, `k.hat(t, vol .16)`, `k.clap(t, vol .35)`, `k.noise(t, dur, {vol .2, low, high, attack, release, sweep})`, `k.whoosh(t, dur, vol .3)`, and `k.rand(seed)`. The release is the last part of `dur`. Too loud together is turned down by itself.
Up to a whole music bed: `for (let b = 0; b * .5 < D; b++) { k.kick(b * .5); k.hat(b * .5 + .25); k.pluck(b * .5, ['A3','C4','E4','G4'][b % 4], .45, .3); }`. Keep music under a voice at `volume` 0.25 or with `dip`.

## What it cannot do

Captions from speech, reading words out loud, speed changes, keyframe curves, blend modes between clips, and changing the frame rate of a video. Say so instead of faking it. Captions can be typed or pasted, one text clip for each phrase.
