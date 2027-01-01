# Montuno

**Claude edits the video. So do you.** Montuno gives Claude a real timeline. Every cut, title, caption and sound is a separate clip that both of you can change, at the same time. Use it [in the Claude app](#use-it-in-the-claude-app) on your computer, or [in your browser](#use-it-in-your-browser) with nothing to install.

![The Montuno editor](docs/editor.jpg)

**[See it and try a small copy](https://montuno-editor.vercel.app)**, or [watch the 34 second film](https://montuno-editor.vercel.app/launch-film.mp4). It was made in Montuno: 56 clips on 7 tracks. Free and open source.

## Use it in the Claude app

The full editor, on your own computer. The Code tab of the app needs a paid Claude plan.

1. Open [montuno-editor.vercel.app/app](https://montuno-editor.vercel.app/app) and press **Open the Claude app**. Your app opens with a message already written.
2. Press Enter. Claude adds Montuno and helps with anything that is missing.
3. Start a new chat and say *"Open the Montuno demo"*. The editor opens beside the chat.

**In a terminal** it takes two commands:

```
claude plugin marketplace add surajmoon6/montuno
claude plugin install montuno@montuno
```

Things you can say in a new chat:

- *"Open the Montuno demo"*
- *"Make a 30 second reel from ~/Movies/interview.mp4"*
- *"Add captions to my reel and lower the music while I speak"*

You need Node 18 or newer and ffmpeg (`brew install ffmpeg` on a Mac). Automatic captions also need [uv](https://docs.astral.sh/uv/) and download a speech model once, about 480 MB. If something is missing, Claude tells you what.

## Use it in your browser

Nothing to install. You need a Claude account and a current Chrome, Edge or Safari.

1. Open the [Montuno editor](https://claude.ai/artifact/LMdnWiN2yY53JYpvjGUtNv) and press **Duplicate**. It works like "Make a copy" in Google Docs: the copy is yours, and only you can see it.
2. Drop in your videos, pictures and music. Cut them by hand, or type what you want in the Ask box.
3. Press **Export**. Your browser makes the MP4, and **Save the video** keeps it.

**For bigger jobs, ask in a Claude chat.** Add the skill once: on claude.ai open [Customize, then Plugins](https://claude.ai/customize/plugins). Choose Add, Add marketplace, Add from a repository, and type `surajmoon6/montuno`. Then add Montuno from the Discover tab. Now keep your editor open next to a chat and say:

- *"Make a 20 second reel about a rainy morning in my Montuno editor"*
- *"Shorten the opening and make the title bigger"*

The plan lands on the timeline first. Then every scene appears as Claude draws it.

What is different in the browser: there are no automatic captions from speech, no Tools tab and no second screen. Your videos are kept in your Claude account when you have a paid Claude plan. On the free plan they stay in the browser you made them in, and a chat cannot change them; the Ask box can.

Only want to try it? [Open the editor on the website](https://montuno-editor.vercel.app/montuno-editor.html), without an account. There you bring Claude's answers over by copy and paste.

## Updates

When a new version is out, an **Update** button appears at the top of the editor. It says what is new, and one press installs it. Your videos, brand and keys stay as they are. The new version is tried out on your computer first. If it does not start, you keep the one you have.

You can also tell Claude *"Update Montuno"*. By hand it takes two commands: `claude plugin marketplace update montuno`, then `claude plugin update montuno@montuno`. Every change is in the [list of versions](CHANGELOG.md).

**Added on your Claude account?** Then the same button tells you where the new version is: open Customize, then Plugins, and choose Check for updates. With Sync automatically, the next ones come by themselves.

**In the browser,** press **Update** at the bottom of your editor's start page. It takes you to [the newest file](https://montuno-editor.vercel.app/#update); choose that file, and your copy runs the new version. Your videos, templates and keys stay. Your copy never looks for a new version by itself, but a chat with Montuno tells you when yours is old.

## What you get

- **A prompt box in the editor.** Select a clip, press `/`, type what you want. It goes to the Claude Code chat you have open, with the selected clip and the time. No extra login.
- **Watch it build.** Replay any video from an empty timeline, step by step. Pause and change any piece, or export the replay as a reel to post.
- **See scenes while they are made.** When Claude draws or renders a scene, it is on the timeline from the start. Its pictures appear as they arrive, with the time that is left, and the finished clip takes their place.
- **Templates.** Save a video you like, with its flow, text styles, animation, sounds and scenes. Start the next one from it, or give an open video its style and watch it change.
- **See what was done.** Every step is listed, by you or by Claude, next to everything that is on screen at the red line.
- **Live changes.** Clips light up as Claude edits. One undo reverses the last change.
- **Ideas with a fix button.** The editor notices music over speech, words that go by too fast, text under phone buttons, and gaps. Claude can add its own ideas.
- **Your own skills, in the editor.** The Tools tab lists the Claude Code skills on your computer. Pick one and say what it should do.
- **My brand.** Save your colours, font and logo once and use them in every video.
- **In your browser too.** The same editor as a page on claude.ai, with your own videos in your own account.
- **All your videos in one place.** The newest one plays at the top, on its own timeline. Rest the pointer on another finished one to play it.
- **Start from an old video.** Copy last week's edit, swap the footage and words.
- **Any screen, or two.** Panels fit small laptops and wide monitors, and you can drag their borders. Put the preview on a second screen, or pick one of three layouts.
- **Your own keys.** Change any shortcut, or start from a set like Premiere Pro, Final Cut Pro, DaVinci Resolve or CapCut.
- **Versions.** One is kept before every prompt. Go back any time.
- **Nothing lost.** If the editor stops, your changes wait on the page and save when it is back. Finished videos are listed in Settings.
- **Two editors at once.** Changes made at the same moment are both kept. Lock a track to keep Claude's editing commands off it.
- **The basics done properly.** Split, trim, snap, layers, captions from speech, titles as real text, seven motion presets, six transitions, music that dips under speech, 9:16, 16:9, 1:1 and 4:5, MP4 export from the original files.

## If something goes wrong

- **In the browser, a chat cannot find your editor.** Open the Montuno editor, press Duplicate, and keep the copy open. Then ask again in the chat.
- **It says "Not connected".** The prompt box works while a chat is listening. Paste the line it shows into your Claude Code chat. One chat hears all your videos.
- **Nothing opens, or a video will not load.** Ask Claude to "run the Montuno doctor". It lists what is missing and how to get it.
- **"Port 4777 is used by another program".** Set `TIMELINE_PORT` to another number, such as 4778.
- **Captions fail.** They need uv, and an internet connection the first time.
- **An update does not work.** The window says why, and nothing changes. Try again later, or use the two commands under Updates.
- **Anything else, or an idea for an update.** Send it with [the help form](https://montuno-editor.vercel.app/#help). It is private and needs no account. Or [open an issue](https://github.com/surajmoon6/montuno/issues/new/choose), which is public. Say what you did and what you saw.

## Good to know

- With Claude Code, everything is a folder on your computer: `~/Movies/Montuno/<video>/` (`~/Videos` on Windows and Linux). Your originals are copied, never changed.
- The editor only answers to your own computer. Video files are not uploaded. Claude sees the frames and words it looks at, as with any file in a chat, and some typefaces load from Google Fonts. Once a day the editor looks on GitHub for a new version; you can switch that off. The [privacy note](PRIVACY.md) has the full list.
- Tested on macOS. Windows and Linux paths are in the code but not tested yet.
- To remove it: `claude plugin uninstall montuno@montuno`. Your videos stay in their folder.
- Not included: speed changes, keyframe curves, colour controls, selecting several clips.

MIT licence. The bundled Archivo typeface is under the SIL Open Font License. The browser version reads and writes video with [Mediabunny](https://mediabunny.dev) (MPL-2.0). An independent project that runs with Claude; not made or endorsed by Anthropic.
