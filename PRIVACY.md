# Privacy

Last changed: 31 December 2026

Montuno runs on your own computer. There is no account, no tracking and no Montuno server. The editor sends nothing to the person who makes it. The only thing that reaches them is a message you choose to send with the help form on the web page.

## What it keeps, on your computer only

- Your videos, edits and exports, in `~/Movies/Montuno` (`~/Videos/Montuno` on Windows and Linux). Delete a video's folder and it is gone.
- Your brand, your shortcut keys and the list of tools for the Tools tab, as hidden files in that same folder.
- Small layout choices, in your browser.
- The newest version number it has seen, as another hidden file in the videos folder.
- A log of the editor, in your computer's temporary folder.

## What it reads

- The footage you give it. It works on copies and never changes the originals.
- The names and descriptions of the Claude Code skills and plugins you have installed, to list them in the Tools tab.

## What leaves your computer, and where it goes

- **Claude Code.** What you type in the prompt box goes to the Claude Code chat you have open, with the selected clip and the time. Claude also sees the frames, words and edits it looks at. Your own agreement with Anthropic covers this, as it does for anything else in a chat.
- **Google Fonts.** The editor loads its typefaces from Google, so Google sees your internet address when you open it.
- **Looking for a new version.** At most once a day the editor reads the newest version number, and what is new in it, from Montuno's public project on GitHub. GitHub sees your internet address, as with any visit. Nothing about you, your videos or your work is sent. When you press Update, Claude Code downloads the new version from the place you installed Montuno from. To stop the daily look, set the environment variable `TIMELINE_UPDATES` to `off`, for example under `env` in Claude Code's settings.
- **Captions, the first time only.** uv downloads Python, a speech program and a speech model (about 480 MB) from their public download sites. Speech is turned into words on your computer. The sound is not uploaded.

## Who can reach the editor

Only your own computer. It does not answer other devices, and it refuses requests made by other websites.

## The Montuno web page

It sets no cookies and has no analytics. Vercel hosts it and keeps ordinary visit records, such as internet addresses. Its two typefaces come from Google Fonts.

**The help form** sends nothing until you press Send. Then it sends what you wrote, whether it is a question, a problem or an idea, the kind of computer for a problem, and your email if you gave it. The message goes through [Web3Forms](https://web3forms.com/privacy), a form service, to the inbox of the person who makes Montuno. Web3Forms also notes your internet address, your browser, the time and the page. It checks messages for spam with other services, which may get your internet address and email. It works from India with servers in several countries, and keeps a copy for up to three years unless it is deleted earlier. Your email is used to answer you, and for nothing else.

"Ask on GitHub" opens GitHub with your words filled in. What you post there is public.

## Questions, and having something deleted

Use the help form at https://montuno-editor.vercel.app/#help. It reaches the person who makes Montuno, who can also delete what you sent. You can open an issue at https://github.com/surajmoon6/montuno/issues/new/choose instead, but issues are public, so leave private details out.
