/**
 * Shell discovery and argv construction for the shell-picker bundle.
 *
 * Plain Node only: no Harness imports, so this module can be exercised outside
 * DSH. The Host executor uses `buildShellArgv` to run the Agent's command text
 * in the selected interpreter, and the HTTP API serves `detectShells` to the
 * panel.
 */

import { execFile } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'

/** UTF-8 output pinning the PowerShell executors prepend to every command. */
export const UTF8_PREAMBLE
  = '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding = [System.Text.UTF8Encoding]::new($false); '

/** A version probe may not run longer than this. */
const PROBE_TIMEOUT_MS = 5000

/** Detected shells, including versions, stay cached for this long. */
const CACHE_TTL_MS = 15000

/** Version-bearing cache shared by the API requests of one Host process. */
let cache = { at: 0, versioned: false, shells: [] }

/**
 * Strip the quotes Windows sometimes keeps in environment values.
 * @param value - a raw environment value, possibly quoted or padded.
 * @returns the unquoted value, or an empty string.
 */
function unquote(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1)
  return text
}

/**
 * The PATH entries of this process, without empty or quoted entries.
 * @returns absolute directory strings in PATH order.
 */
export function envPathEntries() {
  const raw = process.env.PATH ?? process.env.Path ?? ''
  return raw.split(path.delimiter).map(unquote).filter(Boolean)
}

/**
 * Whether a path names an executable this Host may spawn.
 *
 * Windows app-execution aliases (the Microsoft Store `pwsh.exe`) refuse
 * `stat` with `EACCES` while still spawning normally, so that error counts as
 * present here; a later spawn either proves it or fails loudly.
 * @param value - an absolute executable path.
 * @returns whether the path looks present.
 */
export function executableLooksPresent(value) {
  try {
    return statSync(value).isFile()
  } catch (error) {
    return error !== null && error !== undefined && error.code === 'EACCES'
  }
}

/**
 * Find the first existing executable among PATH entries.
 * @param names - executable file names to try, in order.
 * @returns the absolute path, or undefined when no entry exists.
 */
export function findOnPath(names) {
  const dirs = envPathEntries()
  for (const name of names) {
    for (const dir of dirs) {
      const candidate = path.join(dir, name)
      if (executableLooksPresent(candidate)) return candidate
    }
  }
  return undefined
}

/**
 * Derive Git Bash candidates from an installed `git.exe`, because a Git for
 * Windows install is often not on PATH as `bash.exe` itself.
 * @param root - the directory holding the discovered `git.exe`.
 * @returns absolute bash.exe candidates for that install.
 */
function gitBashCandidates(root) {
  return [
    path.resolve(root, '..', 'bin', 'bash.exe'),
    path.resolve(root, '..', 'usr', 'bin', 'bash.exe'),
  ]
}

/**
 * The shell families this Host probes, in detection priority order.
 * @returns definition records with candidate paths and PATH names.
 */
function shellDefinitions() {
  if (process.platform !== 'win32') {
    return [
      {
        kind: 'bash',
        name: 'Bash',
        dialect: 'bash',
        candidates: ['/bin/bash', '/usr/bin/bash', '/usr/local/bin/bash', '/bin/sh'],
        names: ['bash', 'zsh', 'sh'],
      },
    ]
  }
  const programFiles = unquote(process.env.ProgramFiles) || 'C:\\Program Files'
  const programFilesX86 = unquote(process.env['ProgramFiles(x86)']) || 'C:\\Program Files (x86)'
  const localAppData = unquote(process.env.LOCALAPPDATA)
  const systemRoot = unquote(process.env.SystemRoot) || 'C:\\Windows'
  const systemDrive = unquote(process.env.SystemDrive) || 'C:'
  return [
    {
      kind: 'powershell7',
      name: 'PowerShell 7',
      dialect: 'powershell',
      candidates: [
        path.join(programFiles, 'PowerShell', '7', 'pwsh.exe'),
        path.join(programFilesX86, 'PowerShell', '7', 'pwsh.exe'),
        path.join(programFiles, 'PowerShell', '7-preview', 'pwsh.exe'),
        ...localAppData === '' ? [] : [path.join(localAppData, 'Microsoft', 'WindowsApps', 'pwsh.exe')],
      ],
      names: ['pwsh.exe'],
    },
    {
      kind: 'powershell5',
      name: 'Windows PowerShell 5.1',
      dialect: 'powershell',
      candidates: [path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')],
      names: ['powershell.exe'],
    },
    {
      kind: 'git-bash',
      name: 'Git Bash',
      dialect: 'bash',
      candidates: [
        path.join(programFiles, 'Git', 'bin', 'bash.exe'),
        path.join(programFilesX86, 'Git', 'bin', 'bash.exe'),
        ...localAppData === '' ? [] : [path.join(localAppData, 'Programs', 'Git', 'bin', 'bash.exe')],
        path.join(programFiles, 'Git', 'usr', 'bin', 'bash.exe'),
      ],
      names: [],
      deriveFromGit: true,
    },
    {
      kind: 'bash',
      name: 'Bash',
      dialect: 'bash',
      candidates: [
        path.join(systemDrive + '\\', 'msys64', 'usr', 'bin', 'bash.exe'),
        path.join(systemDrive + '\\', 'cygwin64', 'bin', 'bash.exe'),
        path.join(systemDrive + '\\', 'cygwin', 'bin', 'bash.exe'),
      ],
      names: ['bash.exe'],
    },
  ]
}

/**
 * Human-readable name for one executable path.
 * @param shellPath - absolute executable path.
 * @param dialect - the shell dialect the path speaks.
 * @returns a short display name.
 */
export function displayNameOf(shellPath, dialect = dialectOf(shellPath)) {
  const base = path.basename(shellPath).toLowerCase()
  const normalized = shellPath.toLowerCase()
  if (base === 'pwsh.exe' || base === 'pwsh') {
    if (normalized.includes('7-preview')) return 'PowerShell 7 (preview)'
    if (normalized.includes('windowsapps')) return 'PowerShell 7 (Store)'
    return 'PowerShell 7'
  }
  if (base === 'powershell.exe' || base === 'powershell') return 'Windows PowerShell 5.1'
  if (dialect === 'bash') {
    if (normalized.includes('\\git\\')) return 'Git Bash'
    if (normalized.includes('msys')) return 'MSYS2 Bash'
    if (normalized.includes('cygwin')) return 'Cygwin Bash'
    return 'Bash'
  }
  return path.basename(shellPath)
}

/**
 * Classify an executable path by its file name.
 * @param shellPath - an executable path or bare command name.
 * @param fallback - the dialect to report when the name is unknown.
 * @returns `bash` for bash-like names and `powershell` otherwise.
 */
export function dialectOf(shellPath, fallback = 'powershell') {
  const base = path.basename(String(shellPath ?? '')).toLowerCase()
  if (base === 'bash.exe' || base === 'bash' || base === 'sh.exe' || base === 'sh' || base === 'zsh.exe' || base === 'zsh') return 'bash'
  if (base === 'pwsh.exe' || base === 'pwsh' || base === 'powershell.exe' || base === 'powershell') return 'powershell'
  return fallback
}

/**
 * The argv for one Agent command in the selected interpreter.
 * @param shellPath - absolute executable path.
 * @param dialect - `bash` or `powershell`.
 * @param command - the command text the Agent supplied.
 * @returns the exact argv to spawn.
 */
export function buildShellArgv(shellPath, dialect, command) {
  if (dialect === 'bash') return [shellPath, '--noprofile', '--norc', '-c', command]
  return [shellPath, '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `${UTF8_PREAMBLE}${command}`]
}

/**
 * Compare two executable paths the way Windows does.
 * @param left - one path.
 * @param right - the other path.
 * @returns whether they name the same file.
 */
export function sameShellPath(left, right) {
  const normalize = (value) => path.resolve(String(value ?? '')).replace(/[\\/]+$/, '').toLowerCase()
  const a = normalize(left)
  const b = normalize(right)
  return a !== '' && a === b
}

/**
 * Read the version text of one probe.
 * @param output - combined stdout/stderr of the probe.
 * @param dialect - the probed shell dialect.
 * @returns a short version string, or null when it could not be parsed.
 */
function parseVersion(output, dialect) {
  const text = String(output ?? '').replace(/^\uFEFF/, '').trim()
  if (text === '') return null
  if (dialect === 'bash') {
    const match = /GNU bash,\s*version\s+([0-9][^\s(]*)/i.exec(text) ?? /\bversion\s+([0-9]+\.[0-9.]+)/i.exec(text)
    if (match !== null) return match[1]
    return text.split(/\r?\n/).find((line) => line.trim() !== '')?.trim().slice(0, 60) ?? null
  }
  const match = /\b(\d+\.\d+(?:\.\d+)*)\b/.exec(text)
  return match === null ? null : match[1]
}

/**
 * Probe one shell's version, bounded and non-fatal.
 * @param shell - a detected shell record.
 * @returns a promise for the version string, or null.
 */
export function probeVersion(shell) {
  const args = shell.dialect === 'bash'
    ? ['--version']
    : ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()']
  return new Promise((resolve) => {
    try {
      execFile(shell.path, args, {
        timeout: PROBE_TIMEOUT_MS,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 256 * 1024,
      }, (error, stdout, stderr) => {
        if (error !== null && error !== undefined && (stdout === '' || stdout === undefined || stdout === null)) {
          resolve(null)
          return
        }
        resolve(parseVersion(`${String(stdout ?? '')}\n${String(stderr ?? '')}`, shell.dialect))
      })
    } catch {
      resolve(null)
    }
  })
}

/**
 * The Windows system directory, used to recognise the WSL launcher.
 * @returns the system-directory path.
 */
function windowsSystemRoot() {
  return unquote(process.env.SystemRoot) || 'C:\\Windows'
}

/**
 * `C:\Windows\System32\bash.exe` launches WSL rather than a Windows-side bash;
 * it cannot run a command in the Session's Windows working directory, so it is
 * never offered.
 * @param candidate - an absolute executable path.
 * @returns whether this is the WSL launcher.
 */
function isWslLauncher(candidate) {
  if (process.platform !== 'win32') return false
  const normalized = path.resolve(candidate).toLowerCase()
  return normalized === path.join(windowsSystemRoot(), 'System32', 'bash.exe').toLowerCase()
}

/**
 * Skip Git's `usr\bin\bash.exe` when the install's `bin\bash.exe` wrapper was
 * already found for the same root; they run the same shell.
 * @param candidate - a candidate bash path.
 * @returns whether a preferred wrapper stubs this candidate.
 */
function hasPreferredWrapper(candidate) {
  const normalized = path.resolve(candidate)
  const suffix = `${path.sep}usr${path.sep}bin${path.sep}bash.exe`
  if (!normalized.toLowerCase().endsWith(suffix.toLowerCase())) return false
  const wrapper = `${normalized.slice(0, -suffix.length)}${path.sep}bin${path.sep}bash.exe`
  return executableLooksPresent(wrapper)
}

/**
 * Skip the Store package's version-pinned `pwsh.exe` alias when the stable
 * `WindowsApps\pwsh.exe` alias for the same app was already found.
 * @param definition - the shell definition being collected.
 * @param candidate - a candidate executable path.
 * @returns whether a preferred alias stubs this candidate.
 */
function hasPreferredStoreAlias(definition, candidate) {
  if (definition.kind !== 'powershell7') return false
  const normalized = path.resolve(candidate).toLowerCase()
  const marker = `${path.sep}windowsapps${path.sep}microsoft.powershell_`
  if (!normalized.includes(marker)) return false
  const stableAlias = path.join(path.dirname(path.dirname(normalized)), 'pwsh.exe')
  return executableLooksPresent(stableAlias)
}

/**
 * Probe installed shells synchronously: filesystem and PATH only.
 * @returns detected shell records without versions, in priority order.
 */
export function installedShells() {
  const seen = new Set()
  const shells = []
  const push = (definition, candidate) => {
    try {
      if (!executableLooksPresent(candidate)) return
    } catch {
      return
    }
    if (isWslLauncher(candidate)) return
    if (definition.dialect === 'bash' && hasPreferredWrapper(candidate)) return
    if (hasPreferredStoreAlias(definition, candidate)) return
    const resolved = path.resolve(candidate)
    const key = resolved.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    shells.push({
      kind: definition.kind,
      name: definition.name,
      dialect: definition.dialect,
      path: resolved,
      version: null,
    })
  }
  for (const definition of shellDefinitions()) {
    for (const candidate of definition.candidates) push(definition, candidate)
    if (definition.deriveFromGit === true) {
      const git = findOnPath(['git.exe', 'git.cmd'])
      if (git !== undefined) {
        for (const candidate of gitBashCandidates(path.dirname(git))) push(definition, candidate)
      }
    }
    if (Array.isArray(definition.names) && definition.names.length > 0) {
      const onPath = findOnPath(definition.names)
      if (onPath !== undefined) push(definition, onPath)
    }
  }
  return shells
}

/**
 * Detect installed shells, with versions, using a short cache.
 * @param options - `invalidate` re-runs discovery; `versions: false` skips probes.
 * @returns a promise for cloned shell records.
 */
export async function detectShells(options = {}) {
  const wantsVersions = options.versions !== false
  const invalidate = options.invalidate === true
  const now = Date.now()
  if (!invalidate && cache.shells.length > 0 && now - cache.at < CACHE_TTL_MS && (!wantsVersions || cache.versioned)) {
    return cache.shells.map((shell) => ({ ...shell }))
  }
  const shells = installedShells()
  if (wantsVersions) {
    await Promise.all(shells.map(async (shell) => {
      shell.version = await probeVersion(shell)
    }))
  }
  cache = { at: now, versioned: wantsVersions, shells }
  return shells.map((shell) => ({ ...shell }))
}

/**
 * Validate that a shell path is currently detected.
 * @param shellPath - a path reported by {@link detectShells}.
 * @returns the matching detected shell, or undefined.
 */
export async function findDetectedShell(shellPath) {
  const shells = await detectShells({ versions: false })
  return shells.find((shell) => sameShellPath(shell.path, shellPath))
}
