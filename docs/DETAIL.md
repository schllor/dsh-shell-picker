# Shell interpreter

Pick which shell the Agent's command tool executes commands in. A chip under the message composer shows the current interpreter; opening it detects the shells installed on this machine and applies the choice to the next command in every session.

## Use

1. Open the panel from either entry point:
   - In a conversation, click the chip below the composer (for example **Shell · PowerShell 7**).
   - At any time, including before a conversation exists, click the terminal icon beside Settings at the sidebar foot.
2. The panel detects installed shells each time it opens. Supported families:
   - **Automatic** — the harness-resolved default (the behavior before this plugin was installed).
   - **PowerShell 7** — `pwsh.exe` from the standard install, the Microsoft Store app alias, or `PATH`.
   - **Windows PowerShell 5.1** — `powershell.exe` from `%SystemRoot%`.
   - **Git Bash** — `bash.exe` from a normal Git for Windows install, including an install found through `git.exe` on `PATH`.
   - **Bash** — MSYS2, Cygwin, or another `bash.exe` on `PATH`.
3. Pick a row. **Scan again** re-runs detection, for example after installing PowerShell 7 or Git.

The selection is saved to this profile, so it survives restarts and applies to every Session. **Automatic** restores the shipped behavior.

## Behavior and limits

- **Windows only.** The picker dispatches the Windows PowerShell executor; other platforms serve no chip.
- **The shipped executor is kept.** The plugin does not replace the `pwsh-sandbox` row. It waits for that executor and replaces the live instance's argv builder, so Plugins **Shell** settings, sandboxing, budgets, output spills, and background jobs keep working unchanged. Automatic calls the shipped builder verbatim.
- **The tool keeps its name.** The model-facing tool remains `pwsh`; in bash mode a runtime prompt section tells the model to write POSIX syntax and that the tool's PowerShell wording does not apply. Switching dialects changes the prompt and invalidates the cached request prefix once.
- **Sandboxing is unchanged.** Commands keep the Session's sandbox mode and approval flow; a chosen interpreter is confined exactly like `pwsh` would be. A shell that needs locations outside the writable roots fails the same way any confined command does.
- **Detection is read-only.** It checks known install locations, the Microsoft Store app alias, and `PATH`, then runs `<shell> --version` or the PowerShell version expression with a five-second bound.
- **Storage is one small profile file.** The selection is saved in `shell-picker.json` inside the profile directory and read for every command, so the choice applies to the next command in every Session without a restart. Removing the bundle leaves that file behind; delete it to reset.
- **A vanished shell falls back.** If a saved executable disappears, Agent commands fall back to Automatic until another shell is chosen; the panel reports the missing selection.
