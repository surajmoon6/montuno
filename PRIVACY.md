# Privacy

Last changed: 1 January 2027

Montuno runs on your own computer, or in your browser as [your own copy of a page on claude.ai](#montuno-in-your-browser). There is no Montuno account, no tracking and no Montuno server. The editor sends nothing to the person who makes it. The only thing that reaches them is a message you choose to send with the help form on the web page.

The first parts are about Montuno with Claude Code, on your computer.

## What it keeps, on your computer only

- Your videos, edits and exports, in `~/Movies/Montuno` (`~/Videos/Montuno` on Windows and Linux). Delete a video's folder and it is gone.
- Your templates, in `Montuno Templates` in that same folder. One that you remove is kept there for 30 days, so that you can put it back, and is then deleted.
- Your brand, your shortcut keys and the list of tools for the Tools tab, as hidden files in that same folder.
- Small layout choices, in your browser.
- The newest version number it has seen, as another hidden file in the videos folder.
- A log of the editor, in your computer's temporary folder.

## What it reads

- The footage you give it. It works on copies and never changes the originals.
- The pictures and clips Claude is making for a video, from the folders Claude names, to show them on the timeline. It works on copies here too.
- The names and descriptions of the Claude Code skills and plugins you have installed, to list them in the Tools tab.

## What leaves your computer, and where it goes

- **Claude Code.** What you type in the prompt box goes to the Claude Code chat you have open, with the selected clip and the time. Claude also sees the frames, words and edits it looks at. Your own agreement with Anthropic covers this, as it does for anything else in a chat.
- **Google Fonts.** The editor loads its typefaces from Google, so Google sees your internet address when you open it.
- **Looking for a new version.** At most once a day the editor reads the newest version number, and what is new in it, from Montuno's public project on GitHub. GitHub sees your internet address, as with any visit. Nothing about you, your videos or your work is sent. When you press Update, Claude Code downloads the new version from the place you installed Montuno from. If you added Montuno on your Claude account, Claude brings new versions itself, and the button only says where to ask for one. To stop the daily look, set the environment variable `TIMELINE_UPDATES` to `off`, for example under `env` in Claude Code's settings.
- **Captions, the first time only.** uv downloads Python, a speech program and a speech model (about 480 MB) from their public download sites. Speech is turned into words on your computer. The sound is not uploaded.

## Who can reach the editor

Only your own computer. It does not answer other devices, and it refuses requests made by other websites.

## Montuno in your browser

The browser version is a page on claude.ai. You press Duplicate and work in your own private copy. The person who makes Montuno cannot see your copy or what is in it.

- **Your work.** With a paid Claude plan, your videos, edits, templates and brand are kept in your Claude account, as the data of your copy. On the free plan, and on a page that is not your own copy, they are kept in that browser only.
- **Your files.** Videos, pictures and sounds you add are kept in that browser. With a paid plan, a copy of each one up to 32 MB goes to your Claude account too, so that you find it on another computer. A video that you delete can be put back for three days. After that it is removed with its files.
- **Claude.** What you type in the Ask box goes to Claude through your own account, with the timeline as text and, when it helps, pictures of the video. A chat that you ask to edit reads the same things. Your own agreement with Anthropic covers this.
- **The finished video** is made in your browser, and the newest one is kept there.
- **When the page opens,** it loads typefaces from Google Fonts and the program that reads and writes video from jsDelivr, a public library. Both see your internet address. Nothing about you or your videos is sent to them.
- **Updates.** Your copy never looks for a new version by itself. When you choose the file of a newer one, that file is kept with your videos. With a paid plan your copy also notes its version and when it was last opened, for a chat that you ask to edit.
- **Sharing.** Your copy is private until you press Share. People you share it with can see what is in it.
- **On the Montuno website** you can try the same editor without an account. It then keeps everything in that browser only.

## The Montuno web page

It sets no cookies and has no analytics. Vercel hosts it and keeps ordinary visit records, such as internet addresses. Its two typefaces come from Google Fonts.

**The help form** sends nothing until you press Send. Then it sends what you wrote, whether it is a question, a problem or an idea, the kind of computer for a problem, and your email if you gave it. The message goes through [Web3Forms](https://web3forms.com/privacy), a form service, to the inbox of the person who makes Montuno. Web3Forms also notes your internet address, your browser, the time and the page. It checks messages for spam with other services, which may get your internet address and email. It works from India with servers in several countries, and keeps a copy for up to three years unless it is deleted earlier. Your email is used to answer you, and for nothing else.

"Ask on GitHub" opens GitHub with your words filled in. What you post there is public.

## Questions, and having something deleted

Use the help form at https://montuno-editor.vercel.app/#help. It reaches the person who makes Montuno, who can also delete what you sent. You can open an issue at https://github.com/surajmoon6/montuno/issues/new/choose instead, but issues are public, so leave private details out.
