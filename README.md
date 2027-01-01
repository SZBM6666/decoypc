# DecoyPC

**Is this file malware? Run it in a fake PC and watch what it steals.**

Someone sent you a file: a free cheat, a mod, a "game I made", a cracked program. Drop it on the page and see what it does before it runs on your computer.

**[Open DecoyPC](https://szbm6666.github.io/decoypc/)**. No account, no upload, nothing to install.

![A file called free_nitro.js is dropped on the page. DecoyPC runs it in the fake PC and answers: Yes. It steals your Discord login.](docs/demo.webp)

The file in the recording is a harmless example. You can run it yourself with the "Fake free Nitro" button on the page.

## What it does

The page contains a small fake PC. It has decoy browser passwords, a decoy Discord login, a decoy crypto wallet and a fake internet. Your file runs in there, and you see what it opens, what it changes and where it tries to send things.

<img src="docs/fake-pc.png" width="420" alt="List of decoys and what was stolen, followed by every step the file took">

Three checks look at every file:

1. **It reads the file.** It opens archives and installers, unpacks Python programs, decodes hidden text and compares the content with known malware.
2. **It runs the file.** Everything happens inside the browser tab. The program never touches your real files.
3. **An AI model gives a second opinion** on Windows programs and PDF files. The model runs on your own computer. It can raise a warning, but it can never cancel one.

## Your file stays with you

The browser itself blocks the page from sending anything (`connect-src 'none'`). Turn off your internet after the page has loaded, and it still works.

There is one exception, and only you can start it. If you paste a download link or press "See what it loads", a separate helper opens that address. It receives the address and nothing else.

## What it can run

| Kind | Examples |
| --- | --- |
| Windows programs | `.exe`, `.dll`, .NET programs, installers |
| Scripts | PowerShell, batch, VBScript, JavaScript, Python |
| Game scripts | Lua for FiveM and Roblox, also protected ones |
| Java | `.jar`, Minecraft mods for Fabric and Forge, server plugins |
| Android | `.apk` in a fake phone |
| Packages | npm, PyPI, editor extensions, browser extensions, AI agent skills |
| Archives | ZIP, RAR, 7z, ISO, MSI and more, also with a password |

A protected script is not called bad just because it is protected. What it does decides.

## What it can't do

- **"We found nothing bad" is not proof that a file is safe.** New or well-hidden malware can get past every scanner, and this one too.
- The fake PC is not a full Windows. Some programs stop early in it. Then the page says "We can't tell" and names the reason.
- Malware can notice that the PC is fake and stay quiet.
- If a file loads its real code from the internet, the owner can change that code after your check.
- [VirusTotal](https://www.virustotal.com) asks about 70 antivirus engines and is better at malware that is already known. Use both. Files that you upload there can be seen by others.

## How good is it?

Measured on 1 January 2027 with files that were kept away from development:

| Files | Flagged |
| --- | --- |
| 367 malicious files | 259 (71%) |
| 458 clean files | 20 (4%) |

The first number leaves out the built-in lists of known bad packages, so it shows how well DecoyPC does on malware that nobody has listed yet. With the lists it flags 309 (84%).

- **Weakest on Windows programs:** it flagged 32 of 55.
- **Most false alarms come from PowerShell and batch scripts:** 13 of 45 clean ones.
- **The clean result is a little too good:** 44 of the 63 clean Windows programs were also in the training data of the AI model.
- **Earlier result:** on 28 December 2026 the same files gave 245 (67%) without the lists, 303 (83%) with them, and 19 false alarms (4%).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
npx github:SZBM6666/decoypc suspicious.zip
npx github:SZBM6666/decoypc suspicious.zip --password 1234
npx github:SZBM6666/decoypc suspicious.zip --json
npx github:SZBM6666/decoypc web
```

The exit code is 0 for nothing bad, 1 for a warning or "can't tell", and 2 for malware.

The last command opens the page from your own computer.

## Use it in your AI agent

Claude Code, Codex and Cursor can check files with it. It works with the subscription you already have, so you don't need an API key.

```sh
claude mcp add decoypc -- npx -y github:SZBM6666/decoypc mcp
codex mcp add decoypc -- npx -y github:SZBM6666/decoypc mcp
```

Then ask: "Check the files in my Downloads folder before I open them."

## How it works

| Folder | Content |
| --- | --- |
| `core/` | Reads files: archives, programs, documents, packages, malware rules |
| `sandbox/` | The fake PC and the fake phone |
| `ai/` | The AI model, see [ai/README.md](ai/README.md) |
| `web/` | The page |
| `bin/` | The command line and the server for AI agents |
| `vendor/` | Engines made by others, see [vendor/README.md](vendor/README.md) |
| `test/` | Tests, with harmless programs that only behave like malware |

Windows programs run on an emulated processor ([Unicorn](https://www.unicorn-engine.org), compiled to WebAssembly) with a Windows written in JavaScript around it. The other languages have their own engines, and all of them see the same fake disk, registry and network.

Run the tests with `npm test`.

## Did it get a file wrong?

Open an [issue](https://github.com/SZBM6666/decoypc/issues) with the name of the file, its SHA-256 and the saved report. **Do not attach malware.** False alarms are as important as missed malware.

## Licences

The project's own code is [MIT](LICENSE). The fake PC in `sandbox/` and the processor emulator are [GPL-2.0](sandbox/LICENSE). The other parts by third parties keep their own licences, listed in [vendor/README.md](vendor/README.md), [core/engine/data/LICENSE.txt](core/engine/data/LICENSE.txt) and [ai/LICENSE-MODEL.txt](ai/LICENSE-MODEL.txt).
