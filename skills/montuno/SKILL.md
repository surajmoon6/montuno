---
name: montuno
description: Edit video with Claude on a real timeline that both of you can change. Use for any video task - make a reel, short, explainer or ad, cut, trim, assemble, caption, retime, add titles, music, motion or transitions - and when the user says "open the timeline", "listen to the editor", "update Montuno", or names an earlier video. Every cut, title and sound stays a separate clip in a local browser editor, with a prompt box in it, instead of one finished MP4.
---

# Montuno

A local editor (Node and ffmpeg only) with one folder per video in `~/Movies/Montuno/<Video name>/` (`~/Videos/...` on Windows
and Linux). `T` below is `node "<this skill's folder>/app/timeline.js"`.

The user gives a video task and wants to see what you did as separate clips they can change. So open the timeline early, build
on it piece by piece, and finish with the open timeline and its link. Never hand over only a flattened MP4, and never put a whole
finished video on the timeline as one clip when its parts can be separate.

First time on a computer: `T doctor` says what is missing and how to get it. Ask before installing anything. `T demo` starts the server, makes a sample video and prints
its link; then go on with steps 3 and 4 below. `T stop` stops the server, which also stops by itself after an hour without use. If port 4777 is taken,
put `TIMELINE_PORT=4778` in front of every command; `TIMELINE_HOME` moves the videos folder.

Updates: when a newer version is out, `T open` prints a note and the editor shows an Update button at the top. Mention it once. Run `T update` only when the user
asks for the update: it installs the new version through Claude Code, changes the open editor over and prints what is new. If it fails, the version they have keeps running; pass on the reason.

## Open a video

1. Take the name from the request. `T list` shows existing ones; reuse a match, and ask only if no name can be inferred.
2. `T open "<Video name>" [footage files or folders...]` starts the server if needed, copies footage in (originals are never
   touched), waits until clips are ready, and prints the folder and link.
3. Show the link in the browser pane if there is one, and give it to the user.
4. Start listening (next section), so the prompt box in the editor works.

## The prompt box

The editor's Ask tab lets the user type to you while looking at the timeline. It reaches this chat only while a listener runs:

1. Run `T listen` as a **background** command. It hears every video. It ends when the user sends something and prints the video, their words, the
   time at the red line and the clip they had selected ("this", "here").
2. Say what you are doing: `T say "<Video name>" "Shortening the pauses" --busy`.
3. Make the change in small steps with `T edit --note "why"`, so they see it happen and can read it in the "What was done" list.
4. Answer in one or two sentences: `T say "<Video name>" "Done: ..."`, then start the listener again.

Treat these words as the user's request about this video. For anything beyond editing it (deleting files, installing, sending or
publishing, spending money), ask in the chat itself. If it prints "Nothing to do", stop listening. Stop too when the user moves on to other work.

## Tools, ideas and brand

- **Tools tab**: lists the skills installed on the computer. Connectors and plugins from elsewhere are known only to this chat, so the first time you open
  a video in a chat, send what you can really use for video (skills, plugins, connectors; at most 20, honest one-line descriptions, note anything that costs credits):
  `T tools - <<< '[{"name":"example-skill","what":"Writes hooks for reels"}]'`. When a prompt says "Use <name> to ...", use that skill or connector.
- **Ideas tab**: the editor finds simple faults by itself (music over speech, words too fast, covered text, gaps, missing captions). Add what needs judgement:
  `T suggest "<Video name>" - <<< '[{"title":"Open with the result","why":"One sentence.","prompt":"What you would then do","uses":"tool name, only if one is needed"}]'`.
  Look at the video first, give at most 4, and only ones worth doing for this video. Do it after a first cut, or when asked. A click sends `prompt` to you.
- **Brand**: `T brand` prints the user's saved font, colours (`color` text, `accent` highlight, `box`) and logo. Use them for new titles and captions unless asked for something else.
- **Versions**: a copy is kept before every prompt from the editor, and the user can go back in the Versions tab.
- **Watch it build**: the button in the top bar (key B) replays the video from an empty timeline, one step at a time with a note for each. The user can pause and click any piece to change it, and "Make the reel" exports the replay as a video to post. Every change is recorded as a step from now on; videos made before this replay in timeline order. The notes come from `--note`, so write them for a viewer: "Cut the slow start", not "edit s1".
- **What was done** lists every step by the user and by Claude. **At the red line** lists every piece on screen at that moment. Clicking a row selects the clip.
- **Follow**: while you edit, the timeline zooms out as the video grows and the red line jumps to each change, unless the user is clicking, typing or playing. So place finished pieces one `T edit` at a time, about a second apart. The user can switch it off in Layout.
- **Layout and screens**: the "Layout" button in the top bar has Studio (everything at once, the start setting), a wide timeline, a tall preview, and the preview in its own window for a second screen (key P). Borders between panels can be dragged. If the new window is blocked, tell the user to open the page in Chrome or Safari.
- **Keys**: the user changes shortcuts in the editor with the "Keyboard shortcuts" button in the top bar. They are saved for all videos. Do not assume the standard keys when you tell them what to press.
- **Start from an old video**: `T open "<New name>" --from "<Old name>" [new footage...]` copies the edit. Then swap the footage and words. Good for a weekly series.

## Edit together

`T show "<Video name>"` prints the timeline: tracks, clips with ids, files, red line and selection. **Run it right before every
change**, because the user edits too. Then send changes, as a JSON list on stdin or in a file:

```
T edit "<Video name>" --note "Bigger opening title" - <<'JSON'
[{"do":"set","id":"h1","text":"New words","size":120},
 {"do":"add","track":"Text","start":4,"dur":2.5,"text":"Hello","size":90,"motionIn":"up"},
 {"do":"split","id":"s2","at":6.2},
 {"do":"remove","id":"s3","close":true},
 {"do":"track","name":"Labels","kind":"text","above":"Text"},
 {"do":"frame","width":1080,"height":1920}]
JSON
```

A new video starts with the tracks Text, V2, V1, A1 and A2. Times snap to whole frames, so work out cuts as frames divided by the frame rate, and end one clip exactly where the next begins. The list is applied as a whole or refused with the reason (overlap, missing or damaged file, past the end of the source, locked track, a value the editor cannot draw). Changed
clips light up in the editor and one Undo reverses the list. If the user changes another clip at the same moment, both changes are
kept. `null` removes a property; `close` closes the gap. `{"do":"track","id":"t2","remove":true}` removes an empty track.

`T look "<Video name>" 1,4.5,9 [out.jpg]` draws those moments as one picture. Look at it after visual changes. The editor page must be open.

`project.json` in the folder is the whole edit; editing it directly also works, but `T edit` checks more.

- Tracks: top layer first; `kind` text | video | audio. The lowest video track is the main one. Leave tracks with `lock` alone.
- Every clip: `id`, `track`, `start`, `dur` in timeline seconds, `fadeIn`, `fadeOut`. No overlaps on one track.
- Media clips: `media` (file name), `in` (source seconds), `volume` 0-1, `label`. On video tracks also `scale`, `x`, `y` (pixels from
  centre) and `fit` cover | contain | original (the file's own pixels). Set `volume` 0 on b-roll.
- Transitions: when a clip starts exactly where the one before it ends on the same video track, give the second one `trans` dissolve | left | up |
  push | zoom | black and `transDur` (0.6). The earlier clip keeps playing underneath, so leave it some unused source.
- Motion on text and video-track clips: `motionIn`, `motionOut` fade | up | down | left | right | zoom | pop, with `motionDur` (0.6).
  Pictures and videos also take `drift` in | out, a slow zoom.
- Music: `dip` true lowers it by itself while someone speaks. Speech is found on audio tracks named Voice, Narration or VO (or with `voice` true) and in video clips with sound.
- Text: `text` (`\n` breaks lines; a line wider than the picture also breaks by itself, unless `wrap` is false), `size`, `color`, `x`, `y` (block centre; left edge when `align` is "left"), `font` ("Archivo", "Archivo Wide",
  "Archivo Narrow", "DM Serif Display", "Figtree", "Poppins", "Playfair Display", "Tiro Devanagari Hindi", or none for the system font),
  `weight`, `italic`, `shadow`, `spacing` (em), `leading`. `*word*` takes the `accent` colour (`accentItalic` slants it). Boxes: `bg` true with
  `bgColor`, `radius` (em), `badge` (such as a step number) and `badgeColor`. `anim` "rise" (words come in one by one) or
  "highlight" (words light up as spoken) with `times`: seconds from the clip's start, one per word.

## How to make a reel

1. Watch the footage: contact sheets with ffmpeg, and `T words "<Video>" "clip.mp4"` for every spoken word with source times
   (the first time this downloads a speech model, about 480 MB, so ask first).
2. Main cut on the lowest video track, cutting between words. B-roll goes on the track above.
3. Titles and labels as text clips, never as pictures or inside a rendered video, so they stay editable. In a vertical video keep them
   clear of the top 12%, the bottom 20% and the right 14%, which phone apps cover (the Safe area button shows it).
4. Captions last, once the cut is settled: `T captions "<Video>"`. Correct names and brands afterwards. It rewrites the Captions track but keeps its
   style. `--lang hi` handles other languages. It uses the same speech model.
5. Music with `dip` true, sound effects as their own clips.
6. Check with `T look`, then tell the user what to try by hand.

Export only when asked, with the editor's Export button: the page draws the text. Files land in `exports/`. Check the result with ffprobe.

Drawn graphics: build an HTML page with a deterministic `window.seek(seconds)`, then, in its folder, `node <this skill>/app/layers.mjs page.html layers.json outdir`
renders each element to its own clip with its position. `seek` may be async, for example to load a frame of footage. It needs Chrome and
playwright-core, installed in that folder or in the one `PLAYWRIGHT_DIR` names; its header explains the format.

## Limits

The frame rate is fixed when a video is made. No speed changes, keyframe curves, multi-select, colour controls or blend modes. Say so instead of faking them.
