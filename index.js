/**
 * Shell interpreter picker — the Host half.
 *
 * The bundle stays a normal plugin: it inserts its own row, waits for the
 * mounted shell executor (`pwsh-sandbox` on Windows), and replaces that live
 * instance's argv builder with one that dispatches to the interpreter a person
 * picked. Automatic (the default) calls the shipped builder unchanged, so the
 * feature is inert until a selection is saved.
 *
 * Everything the shipped executor owns is preserved: sandbox confinement,
 * deadlines, output caps, background handles, and the Shell settings page bound
 * to the untouched `pwsh-sandbox` row. Only the argv of one command changes.
 *
 * The saved selection lives in `shell-picker.json` inside the profile directory
 * and is read for every command, so the choice applies to the next command in
 * every Session without restarting a plugin or reloading a row.
 */

import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  buildShellArgv,
  detectShells,
  dialectOf,
  displayNameOf,
  executableLooksPresent,
  findDetectedShell,
} from './shells.js'

/** Route prefix of this plugin's HTTP API. */
const API_PREFIX = '/shell-picker/api'

/** Largest accepted request body. */
const MAX_BODY_BYTES = 64 * 1024

/** File name of the saved selection inside the profile directory. */
const STATE_FILE_NAME = 'shell-picker.json'

/**
 * One API failure with an HTTP status and a stable code.
 */
class ApiError extends Error {
  /**
   * @param status - HTTP status to answer with.
   * @param code - stable machine-readable code.
   * @param message - human-readable message.
   */
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/**
 * Normalize one stored selection record.
 * @param input - a parsed record, a row config, or anything else.
 * @returns `{ path, dialect }`; an empty path means Automatic.
 */
function normalizeSelection(input) {
  const record = input !== null && typeof input === 'object' ? input : {}
  const shellPath = typeof record.selectedShell === 'string' ? record.selectedShell.trim() : ''
  if (shellPath === '') return { path: '', dialect: 'powershell' }
  const dialect = record.selectedDialect === 'bash' || record.selectedDialect === 'powershell'
    ? record.selectedDialect
    : dialectOf(shellPath)
  return { path: shellPath, dialect }
}

/**
 * Read the saved selection, treating a missing or malformed file as Automatic.
 * @param file - absolute path of the selection file.
 * @returns the normalized selection.
 */
function readSelectionFile(file) {
  try {
    return normalizeSelection(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return { path: '', dialect: 'powershell' }
  }
}

/**
 * Write the selection atomically so a concurrent command never reads a partial file.
 * @param file - absolute path of the selection file.
 * @param selection - the normalized selection to store.
 */
function writeSelectionFile(file, selection) {
  const temporary = `${file}.${process.pid}.tmp`
  const body = JSON.stringify({
    version: 1,
    selectedShell: selection.path,
    selectedDialect: selection.dialect,
  }, null, 2)
  writeFileSync(temporary, `${body}\n`, 'utf8')
  renameSync(temporary, file)
}

/**
 * What new Agent commands actually run through right now.
 * @param shell - the mounted shell executor, when available.
 * @param readSelection - the live selection reader.
 * @returns the resolved shell record.
 */
function resolvedInfo(shell, readSelection) {
  const selection = readSelection()
  if (selection.path !== '' && executableLooksPresent(selection.path)) {
    return {
      path: selection.path,
      name: displayNameOf(selection.path, selection.dialect),
      dialect: selection.dialect,
      auto: false,
    }
  }
  let autoPath = ''
  try {
    autoPath = typeof shell?.pwshPath === 'string' ? shell.pwshPath : ''
  } catch {
    autoPath = ''
  }
  return {
    path: autoPath,
    name: displayNameOf(autoPath, 'powershell'),
    dialect: 'powershell',
    auto: true,
  }
}

/**
 * Whether the saved selection still names an installed executable.
 * @param readSelection - the live selection reader.
 * @returns false when Automatic is saved or the saved path resolves.
 */
function selectionResolves(readSelection) {
  const selection = readSelection()
  return selection.path === '' || executableLooksPresent(selection.path)
}

/**
 * The runtime prompt correction for a non-PowerShell selection.
 *
 * The model-facing tool is named `pwsh`, so a bash selection needs one
 * explicit instruction that the tool's PowerShell wording does not apply.
 * @param readSelection - the live selection reader.
 * @returns prompt text, or an empty string for the PowerShell dialect.
 */
function shellPromptText(readSelection) {
  const selection = readSelection()
  if (selection.path === '' || selection.dialect !== 'bash' || !executableLooksPresent(selection.path)) return ''
  const name = displayNameOf(selection.path, 'bash')
  return [
    '## Agent shell',
    '',
    `The command tool on this host is named \`pwsh\`, but it executes every command in ${name}, a POSIX bash at \`${selection.path}\`. Ignore the tool description's PowerShell wording. Write POSIX shell syntax: \`$NAME\` environment variables and POSIX quoting; pass an absolute Windows path as \`/c/...\` when a command needs one. PowerShell cmdlets, \`$env:NAME\`, and PowerShell-only parameters do not apply.`,
  ].join('\n')
}

/**
 * The one dispatcher installed on the mounted executor.
 *
 * Plugin rows can be replaced while earlier generations are still tearing down,
 * so the patch is installed once and reference-counted instead of nested: every
 * apply shares the same dispatcher, and only the last disposal removes it. That
 * keeps disposal order from ever restoring a stale generation's closure.
 */
const shellDispatch = {
  shell: null,
  reader: null,
  users: 0,
  dispatch: null,
}

/**
 * Install or join the shared shell dispatcher.
 *
 * The shipped executor's `argv` lives on its prototype; an own `argv` on the
 * instance can only be a dispatcher left by an earlier generation of this
 * plugin. Acquisition therefore always falls back to the prototype builder and
 * release always removes the own property.
 * @param shell - the mounted shell executor service.
 * @param readSelection - the live selection reader.
 * @returns a disposer releasing this caller's reference.
 */
function installShellDispatch(shell, readSelection) {
  if (shell === null || shell === undefined || typeof shell.argv !== 'function') return () => {}
  if (shellDispatch.shell !== null && shellDispatch.shell !== shell) {
    if (shellDispatch.shell.argv === shellDispatch.dispatch) delete shellDispatch.shell.argv
    shellDispatch.dispatch = null
  }
  shellDispatch.shell = shell
  shellDispatch.reader = readSelection
  shellDispatch.users += 1
  if (shellDispatch.dispatch === null) {
    const prototypeArgv = Object.getPrototypeOf(shell)?.argv
    const baseArgv = typeof prototypeArgv === 'function' ? prototypeArgv : shell.argv
    const dispatch = function dispatchArgv(spec) {
      const reader = shellDispatch.reader
      const selection = reader === null ? { path: '', dialect: 'powershell' } : reader()
      if (selection.path === '' || !executableLooksPresent(selection.path)) return baseArgv.call(this, spec)
      return buildShellArgv(selection.path, selection.dialect, spec.command)
    }
    shellDispatch.dispatch = dispatch
    shell.argv = dispatch
  }
  const owner = shellDispatch.dispatch
  let released = false
  return () => {
    if (released) return
    released = true
    shellDispatch.users -= 1
    if (shellDispatch.users > 0) return
    if (shell.argv === owner) delete shell.argv
    shellDispatch.shell = null
    shellDispatch.reader = null
    shellDispatch.dispatch = null
  }
}

/**
 * Answer with one JSON body.
 * @param res - the node response.
 * @param status - HTTP status.
 * @param body - JSON-serializable body.
 */
function sendJson(res, status, body) {
  if (res.writableEnded || res.headersSent) return
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(text)
}

/**
 * Read a bounded JSON request body.
 * @param req - the node request.
 * @returns a promise for the parsed body (an empty object when absent).
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new ApiError(413, 'body-too-large', 'The request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolve(parsed !== null && typeof parsed === 'object' ? parsed : {})
      } catch {
        reject(new ApiError(400, 'bad-json', 'The request body is not valid JSON.'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Dispatch one API request.
 * @param deps - the shell executor, the selection reader, its writer, and its storage.
 * @param req - the node request.
 * @param res - the node response.
 */
async function handleApi(deps, req, res) {
  const { connection, shell, readSelection, persistSelection, storage } = deps
  try {
    if (connection.requestRejection(req) !== undefined) {
      sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'This request is not allowed from its origin.' } })
      return
    }
    const url = new URL(req.url ?? '/', 'http://dsh.internal')
    const action = url.pathname.startsWith(`${API_PREFIX}/`)
      ? url.pathname.slice(API_PREFIX.length + 1)
      : ''
    if (action === '' || action.includes('/')) {
      throw new ApiError(404, 'not-found', 'Unknown shell-picker API method.')
    }
    if (req.method === 'GET' && action === 'state') {
      sendJson(res, 200, {
        ok: true,
        platform: process.platform,
        storage,
        selection: readSelection(),
        resolved: resolvedInfo(shell, readSelection),
        selectionResolves: selectionResolves(readSelection),
      })
      return
    }
    if (req.method === 'GET' && action === 'shells') {
      const invalidate = url.searchParams.get('refresh') === '1'
      const shells = await detectShells({ invalidate, versions: true })
      sendJson(res, 200, {
        ok: true,
        platform: process.platform,
        storage,
        shells,
        selection: readSelection(),
        resolved: resolvedInfo(shell, readSelection),
        selectionResolves: selectionResolves(readSelection),
      })
      return
    }
    if (req.method === 'POST' && action === 'select') {
      const body = await readJsonBody(req)
      const requested = typeof body.path === 'string' ? body.path.trim() : ''
      let next = { path: '', dialect: 'powershell' }
      if (requested !== '') {
        const detected = await findDetectedShell(requested)
        if (detected === undefined) {
          throw new ApiError(409, 'not-detected', 'That shell is not installed anymore; scan again and pick a detected shell.')
        }
        next = { path: detected.path, dialect: detected.dialect }
      }
      try {
        persistSelection(next)
      } catch (error) {
        throw new ApiError(500, 'save-failed', `The selection could not be saved: ${error instanceof Error ? error.message : String(error)}`)
      }
      sendJson(res, 200, {
        ok: true,
        storage,
        selection: next,
        resolved: resolvedInfo(shell, readSelection),
      })
      return
    }
    throw new ApiError(405, 'method-error', `Method ${req.method ?? '?'} is not allowed for this API method.`)
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } })
      return
    }
    const message = error instanceof Error ? error.message : String(error)
    sendJson(res, 500, { ok: false, error: { code: 'internal', message } })
  }
}

/**
 * Host half of the bundle.
 * @param ctx - the plugin context.
 * @param config - the row configuration, used only as the initial seed for a
 *   profile that kept a selection from an earlier version of this plugin.
 */
export function apply(ctx, config) {
  // The shipped executor this dispatches for only exists on Windows.
  if (process.platform !== 'win32') return

  const profile = ctx.get('profileContext')
  const stateFile = typeof profile?.dir === 'string' ? path.join(profile.dir, STATE_FILE_NAME) : undefined
  const seed = normalizeSelection(config)
  let memorySelection = stateFile === undefined ? seed : null

  /**
   * Read the selection on every command so every Session and every reload sees
   * the newest saved value.
   * @returns the normalized selection.
   */
  const readSelection = () => {
    if (stateFile === undefined) return memorySelection
    return readSelectionFile(stateFile)
  }

  /**
   * Persist one selection.
   * @param selection - the normalized selection to store.
   */
  const persistSelection = (selection) => {
    if (stateFile === undefined) {
      memorySelection = selection
      return
    }
    writeSelectionFile(stateFile, selection)
  }

  const storage = stateFile === undefined ? 'memory' : 'profile'

  ctx.inject(['shell'], (shellCtx) => {
    shellCtx.effect(
      () => installShellDispatch(shellCtx.shell, readSelection),
      'shell-picker: shell dispatch',
    )
  })

  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: 'shell-picker',
      order: 1005,
      text: () => shellPromptText(readSelection),
    }), 'shell-picker: prompt section')
  })

  ctx.inject(['webServer', 'connection', 'shell'], (apiCtx) => {
    const deps = {
      connection: apiCtx.connection,
      shell: apiCtx.shell,
      readSelection,
      persistSelection,
      storage,
    }
    apiCtx.effect(() => apiCtx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: (req, res) => {
        void handleApi(deps, req, res)
      },
    }), 'shell-picker: api route')
  })
}

export default apply
