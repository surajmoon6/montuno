# Montuno

**Claude edits the video. So do you.** Montuno gives Claude Code a real timeline. Every cut, title, caption and sound is a separate clip that both of you can change, at the same time.

![The Montuno editor](docs/editor.jpg)

**[See it and try a small copy](https://montuno-editor.vercel.app)**, or [watch the 34 second film](https://montuno-editor.vercel.app/launch-film.mp4). It was made in Montuno: 56 clips on 7 tracks. Free and open source.

## Install

```
claude plugin marketplace add surajmoon6/montuno
claude plugin install montuno@montuno
```

Then start a new Claude Code chat and say one of these:

- *"Open the Montuno demo"*
- *"Make a 30 second reel from ~/Movies/interview.mp4"*
- *"Add captions to my reel and lower the music while I speak"*

You need Node 18 or newer and ffmpeg (`brew install ffmpeg` on a Mac). Automatic captions also need [uv](https://docs.astral.sh/uv/) and download a speech model once, about 480 MB. If something is missing, Claude tells you what.

## Updates

When a new version is out, an **Update** button appears at the top of the editor. It says what is new, and one press installs it. Your videos, brand and keys stay as they are. The new version is tried out on your computer first. If it does not start, you keep the one you have.

You can also tell Claude *"Update Montuno"*. By hand it takes two commands: `claude plugin marketplace update montuno`, then `claude plugin update montuno@montuno`. Every change is in the [list of versions](CHANGELOG.md).

## What you get

- **A prompt box in the editor.** Select a clip, press `/`, type what you want. It goes to the Claude Code chat you have open, with the selected clip and the time. No extra login.
- **Watch it build.** Replay any video from an empty timeline, step by step. Pause and change any piece, or export the replay as a reel to post.
- **See what was done.** Every step is listed, by you or by Claude, next to everything that is on screen at the red line.
- **Live changes.** Clips light up as Claude edits. One undo reverses the last change.
- **Ideas with a fix button.** The editor notices music over speech, words that go by too fast, text under phone buttons, and gaps. Claude can add its own ideas.
- **Your own skills, in the editor.** The Tools tab lists the Claude Code skills on your computer. Pick one and say what it should do.
- **My brand.** Save your colours, font and logo once and use them in every video.
- **All your videos in one place.** The newest one plays at the top, on its own timeline. Rest the pointer on another finished one to play it.
- **Start from an old video.** Copy last week's edit, swap the footage and words.
- **Any screen, or two.** Panels fit small laptops and wide monitors, and you can drag their borders. Put the preview on a second screen, or pick one of three layouts.
- **Your own keys.** Change any shortcut, or start from a set like Premiere Pro, Final Cut Pro, DaVinci Resolve or CapCut.
- **Versions.** One is kept before every prompt. Go back any time.
- **Nothing lost.** If the editor stops, your changes wait on the page and save when it is back. Finished videos are listed in Settings.
- **Two editors at once.** Changes made at the same moment are both kept. Lock a track to keep Claude's editing commands off it.
- **The basics done properly.** Split, trim, snap, layers, captions from speech, titles as real text, seven motion presets, six transitions, music that dips under speech, 9:16, 16:9, 1:1 and 4:5, MP4 export from the original files.

## If something goes wrong

- **It says "Not connected".** The prompt box works while a chat is listening. Paste the line it shows into your Claude Code chat. One chat hears all your videos.
- **Nothing opens, or a video will not load.** Ask Claude to "run the Montuno doctor". It lists what is missing and how to get it.
- **"Port 4777 is used by another program".** Set `TIMELINE_PORT` to another number, such as 4778.
- **Captions fail.** They need uv, and an internet connection the first time.
- **An update does not work.** The window says why, and nothing changes. Try again later, or use the two commands under Updates.
- **Anything else, or an idea for an update.** Send it with [the help form](https://montuno-editor.vercel.app/#help). It is private and needs no account. Or [open an issue](https://github.com/surajmoon6/montuno/issues/new/choose), which is public. Say what you did and what you saw.

## Good to know

- Everything is a folder on your computer: `~/Movies/Montuno/<video>/` (`~/Videos` on Windows and Linux). Your originals are copied, never changed.
- The editor only answers to your own computer. Video files are not uploaded. Claude sees the frames and words it looks at, as with any file in a chat, and some typefaces load from Google Fonts. Once a day the editor looks on GitHub for a new version; you can switch that off. The [privacy note](PRIVACY.md) has the full list.
- Tested on macOS. Windows and Linux paths are in the code but not tested yet.
- To remove it: `claude plugin uninstall montuno@montuno`. Your videos stay in their folder.
- Not included: speed changes, keyframe curves, colour controls, selecting several clips.

MIT licence. The bundled Archivo typeface is under the SIL Open Font License. An independent project that runs with Claude Code; not made or endorsed by Anthropic.
