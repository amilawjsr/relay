# Relay

Speak a goal, choose an orchestrator and give it a team of specialists. Relay runs on your computer, uses signed-in coding tools and shows each handoff, the files changed and the final answer.

## Install once

Choose a folder where you want to keep Relay, then run the command for your system. No GitHub account is needed to install. Sign in to your coding tools separately and connect GitHub only if you want to publish projects.

**macOS** · In Terminal with Git and Homebrew installed, run

```sh
git clone https://github.com/amilawjsr/relay && ./relay/install.sh
```

**Windows x64** · In PowerShell with Git and WinGet available, run

```powershell
git clone https://github.com/amilawjsr/relay; if ($?) { powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\relay\install.ps1" }
```

The installer checks dependencies, downloads a checksum-verified Whisper Large v3 Turbo quantized model (574 MB), then opens [Relay](http://127.0.0.1:4783/). Windows also downloads a verified x64 whisper.cpp release. Allow time for downloads and any OS prompts. An existing Node installation should be version 22.12 or newer. macOS needs Xcode Command Line Tools for the optional desktop bridge.

**Reopen** with Relay in your user Applications folder on Mac or the Start menu on Windows. On Mac, `~/.local/bin/relay` also works. From the checkout, `node launch.mjs` starts the portal, `node relay.mjs` opens the interactive terminal, and `node server.mjs` runs the server in the foreground. Use `node launch.mjs --stop` to stop the background server after all runs finish. No npm install is required.

## Update Relay

On macOS, run `relay update` or `~/.local/bin/relay update` if that directory is missing from PATH. In Windows PowerShell, run `.\relay.cmd update` in the checkout. Both platforms can use `node launch.mjs update` there.

**Upgrading an older installation for the first time?** Finish any active work, then run the following from the original Relay checkout on a clean main branch.

```sh
git pull --ff-only && node launch.mjs update
```

In Windows PowerShell 5 use `git pull --ff-only; if ($?) { node launch.mjs update }`. The updater checks the official origin and refuses dirty or diverged checkouts. It fetches main, checks for active operations, fast-forwards and starts the local server. Reload the browser tab. Project files, history, queued turns and the transcription model live outside the checkout. If the macOS bridge changes, you may need to grant Accessibility again.

## Work in a conversation

Start with a quick setup (Solo, Build & review, or Research) or customize your own personas. Quick setups replace the draft team. Save or start a task to keep the setup.

- **Next turn** sends a follow-up immediately when free, or queues it behind ready work. Press Enter to send and Shift + Enter for a new line. Dictation works here too. End with “Relay, run task” to send using the selected timing.
- **Guide this run** adds instructions at the next orchestration decision. It does not interrupt a tool already executing.
- **Schedule** uses local time. Keep the server running and the computer awake for timely execution. Pending work survives restarts. Overdue work starts when available.
- **Queue** shows pending turns. Move a turn to the front to clear its schedule, cancel it, or pause and resume the conversation. Only one run executes at once. Stopped, blocked, failed or interrupted runs pause their pending follow-ups for review.
- **Flow** shows the handoffs, elapsed time and provider-reported usage. Select a step to see its assignment and response. Cache subsets are shown separately without adding them to input twice. Missing metrics are unknown.
- **Output** keeps project previews and intermediate files beside the conversation. Open a file to see its current contents. CSV, TSV and JSON files show a sample of up to 100 rows and 12 columns, with bars scaled by column. File inspection is limited to 1 MB. **Log** shows tool events and messages.

Follow-ups reuse the conversation’s original team configuration. Relay passes recent goals, guidance and outcomes from the same project and conversation to the selected harnesses. Context is bounded to eight previous turns and 16,000 characters. The full local run history remains available under Runs. Use a new task for independent work. The interactive terminal also supports `/next TEXT` and `/queue`.

## Give Relay a goal

1. Open **Harnesses** to check connections. Sign in where prompted. Relay rechecks the login. Use **Rescan** after installing another tool. Use only providers and projects you trust.
2. Pick an existing project or leave **New project** selected. The first run creates a Git project under Documents/Relay Projects. Select the orchestrator and model. Click a persona to edit its purpose, model, capability and enabled state. The settings are saved per project. Only Build and Fix personas may request file edits.
3. Click the microphone, allow microphone access and speak. Click again or enable silence detection. For example, “Build a one-page timer with keyboard controls. Have the reviewer check accessibility. Relay, run task.” Omit the launch phrase to review the transcript. Ambiguous routing stays in draft. You can type a goal too.
4. The orchestrator decides which enabled personas to call after each result. Explicit requests such as “Ask Claude Code to review” can add a specialist for that run. The orchestrator can finish immediately or report a blocker. Settings limit delegation to 1–10 assignments. Guide the next decision in the live console, or stop a run. Stopping leaves any existing file changes in place.
5. **Runs** shows decisions, reported tools, command output, elapsed time, tokens and changed files. Expand a handoff for its report. Use **Preview** for local HTML, open a running localhost URL for a development server, or choose **Watch window** to share a desktop app or tab into the viewer. The browser asks for permission each time. Screen video stays in the browser. Some apps block embedding. Open those in a tab. Static previews restrict external resources and use relative asset paths.
6. **GitHub** shows the repository root, branch, author, changed files and tracked diff. Inspect new files before selecting them for a commit. Create a branch, publish committed history privately or push to the configured GitHub origin, then open a PR. Publishing requires explicit controls in the portal. Check for secrets first.

## Connectors and limits

| Harness | Connection | What Relay can see |
| --- | --- | --- |
| ChatGPT Codex | codex CLI, including the bundled Mac binary | Model cache, account windows and JSON events |
| Claude Code | claude CLI | Restricted file tools, usage and any rate-limit events |
| Antigravity | agy CLI | Models, quota pools and sandboxed file tools. Headless terminal commands are disabled |
| Grok Build | cursor-agent from the Grok Build installation | Sandbox events, models and reported usage. Check the signed-in account |
| ChatGPT and Grok Bot | macOS Relay Bridge | Paired chat text using the current app model. No direct project access or token meter |

Install at least one supported coding CLI for file work. Relay discovers executables on PATH and common local paths. Windows supports native executables and standard npm entry points for Codex and Claude. Some other CLIs are listed for discovery only. Availability and behavior depend on the installed versions. The macOS bridge needs Accessibility permission. Open a dedicated private chat in each app with an empty composer and pair it in Harnesses. Keep that chat selected and leave the composer alone during a run. If a pairing cannot be verified, reconnect it. Do not pair the conversation controlling Relay.

**Usage** shows reported windows and locally recorded totals. Missing provider metrics remain unknown. Cached-token accounting varies. At 10% remaining or below, Relay asks before a handoff. It suggests a connected alternative when available, with CLI preference and write restrictions. You may keep a nonempty allowance, switch this role for the run or stop. A quota or authentication error can prompt a retry. Check partial changes before retrying. The terminal supports `/switch NUMBER` and `/help`.

## Privacy and operation

Relay binds to loopback. Audio is transcribed locally and temporary WAV files are removed after processing. Assigned providers receive the goal, instructions, relevant prior reports and any requested PR diff. CLI tools can read project content and use their own network and account settings. Their permissions vary. Grok Build receives workspace trust. A role is not an operating system security boundary. Use a separate trusted checkout. Never include credentials in prompts or files exposed to providers.

Local history, task text, outputs, tracked filenames, project paths, team configuration and desktop pairing data are stored under `~/Library/Application Support/Relay` on Mac or `%LOCALAPPDATA%\Relay` on Windows. Local history is plaintext. Stop the server before removing its state file to clear history and pairings. Removing the checkout, launcher and application data uninstalls Relay. Shared tools installed by the package manager remain available.

## Development

Run `node --test` from the checkout. Integration tests use isolated simulated providers, no paid accounts. Set `RELAY_PORT` and `RELAY_DATA` to isolate a development instance. Set `RELAY_NO_DESKTOP=1` to skip desktop discovery. See [third-party notices](Notices.txt).

## License

Relay is released under the [MIT License](LICENSE). See [third-party notices](Notices.txt) for bundled assets.
