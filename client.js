/**
 * Shell interpreter picker — the browser half.
 *
 * A compact chip below the composer and a sidebar-foot action both open the
 * same dialog. Opening it detects the shells installed on the Host and lets the
 * person pick one; the Host persists the choice and applies it to the next
 * command in every session.
 */

window.__ModuleLoader__.load({
  id: 'dsh-shell-picker',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    const NS = 'shell.picker'
    const STYLE_SELECTOR = 'style[data-dsh-shell-picker="1"]'
    const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

    const en = {
      shellWord: 'Shell',
      chipTitle: 'Shell used by the Agent\u2019s commands',
      title: 'Shell interpreter',
      subtitle: 'The Agent runs shell commands through the selected interpreter. Opening this panel detects the shells installed on this machine first.',
      automatic: 'Automatic',
      automaticDescription: 'Use the shell the harness resolves for this platform.',
      automaticBadge: 'System default',
      resolvedAtRunTime: 'Resolved when a command runs',
      detected: 'Detected shells',
      rescan: 'Scan again',
      scanning: 'Scanning\u2026',
      detectFailed: 'Could not detect the installed shells.',
      retry: 'Retry',
      close: 'Close',
      applyHint: 'Applies to the Agent\u2019s next command in every session.',
      bashHint: 'Bash mode: the command tool is still named pwsh, but it runs POSIX/bash commands. Absolute Windows paths can be written as /c/\u2026.',
      saveFailed: 'The selection could not be saved.',
      notDetected: 'That shell is no longer installed. Scan again and pick a detected shell.',
      forbidden: 'The host refused this page\u2019s request.',
      empty: 'No other shell was found besides the system default.',
      missingSelection: 'The saved shell is no longer installed, so Automatic is in use. Pick another shell or restore Automatic.',
      version: 'Version',
      powershellDialect: 'PowerShell',
      bashDialect: 'bash',
      selectedBadge: 'Selected',
    }

    const zh = {
      shellWord: 'Shell',
      chipTitle: 'Agent 命令使用的 Shell 解释器',
      title: 'Shell 解释器',
      subtitle: 'Agent 的 shell 命令会交给所选解释器执行。打开本面板时会先自动探测本机已安装的 shell。',
      automatic: '自动',
      automaticDescription: '使用 harness 为该平台解析出的默认 shell。',
      automaticBadge: '系统默认',
      resolvedAtRunTime: '运行时解析',
      detected: '已探测到的 shell',
      rescan: '重新扫描',
      scanning: '扫描中\u2026',
      detectFailed: '无法探测已安装的 shell。',
      retry: '重试',
      close: '关闭',
      applyHint: '对之后所有会话中 Agent 执行的下一条命令生效。',
      bashHint: 'bash 模式：命令工具仍名为 pwsh，但会执行 POSIX/bash 命令。Windows 绝对路径可写成 /c/\u2026 的形式。',
      saveFailed: '保存选择失败。',
      notDetected: '该 shell 已不存在，请重新扫描后选择探测到的 shell。',
      forbidden: '宿主拒绝了来自此页面的请求。',
      empty: '除系统默认外没有探测到其他 shell。',
      missingSelection: '已保存的 shell 不存在，当前使用“自动”。请另选一个 shell 或恢复“自动”。',
      version: '版本',
      powershellDialect: 'PowerShell',
      bashDialect: 'bash',
      selectedBadge: '已选择',
    }

    const CSS = `
      .dsp_chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 22px;
        max-width: 300px;
        padding: 0 8px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        line-height: 1;
        cursor: pointer;
      }
      .dsp_chip:hover,
      .dsp_chip:focus-visible {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .dsp_chip:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
      .dsp_chipPrefix {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        letter-spacing: 0.02em;
      }
      .dsp_chipDivider { color: var(--dsw-alias-border-l2); }
      .dsp_chipIcon { flex: none; display: inline-flex; }
      .dsp_chipLabel {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--dsw-alias-label-primary);
      }
      .dsp_chevron { flex: none; display: inline-flex; opacity: 0.65; }
      .dsp_footerBtn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
      }
      .dsp_footerBtn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsp_footerBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsp_backdrop {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: var(--dsw-alias-bg-mask-1);
      }
      .dsp_dialog {
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        display: flex;
        flex-direction: column;
        width: 560px;
        max-width: 100%;
        max-height: min(78vh, 720px);
        border: 0;
        border-radius: var(--dsw-radius-lg, 12px);
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 18px 48px rgba(0, 0, 0, 0.24));
        overflow: hidden;
        outline: none;
      }
      .dsp_header {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 18px 20px 12px;
      }
      .dsp_headerText { flex: 1; min-width: 0; }
      .dsp_title {
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        line-height: 22px;
      }
      .dsp_subtitle {
        margin: 4px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 18px;
      }
      .dsp_close {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
      }
      .dsp_close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsp_close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsp_body {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 4px 12px 12px;
      }
      .dsp_groupLabel {
        padding: 8px 8px 4px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }
      .dsp_row {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        margin: 2px 0;
        padding: 10px 10px;
        border: 1px solid transparent;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .dsp_row:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .dsp_row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
      .dsp_rowSelected {
        border-color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-interactive-bg-hover);
      }
      .dsp_row:disabled { cursor: default; opacity: 0.6; }
      .dsp_radio {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        margin-top: 2px;
        border: 1.5px solid var(--dsw-alias-border-l2);
        border-radius: 999px;
        color: var(--dsw-alias-bg-base);
      }
      .dsp_radioOn {
        border-color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-brand-primary);
      }
      .dsp_radioDot {
        width: 6px;
        height: 6px;
        border-radius: 999px;
        background: currentColor;
      }
      .dsp_rowBody { flex: 1; min-width: 0; }
      .dsp_rowTitle {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 500;
        line-height: 18px;
      }
      .dsp_badge {
        padding: 0 6px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        color: var(--dsw-alias-label-secondary);
        font-size: 10.5px;
        font-weight: 400;
        line-height: 16px;
        white-space: nowrap;
      }
      .dsp_badgeAccent {
        border-color: var(--dsw-alias-brand-primary);
        color: var(--dsw-alias-brand-primary);
      }
      .dsp_rowDescription {
        margin-top: 2px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 17px;
        overflow-wrap: anywhere;
      }
      .dsp_path {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px;
      }
      .dsp_spinner {
        flex: none;
        width: 12px;
        height: 12px;
        margin-top: 4px;
        border: 2px solid var(--dsw-alias-border-l2);
        border-top-color: var(--dsw-alias-brand-primary);
        border-radius: 999px;
        animation: dsp_spin 0.8s linear infinite;
      }
      @keyframes dsp_spin { to { transform: rotate(360deg); } }
      .dsp_notice {
        margin: 8px 2px 4px;
        padding: 8px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-left: 2px solid var(--dsw-alias-state-warn-primary);
        border-radius: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 17px;
      }
      .dsp_noticeError {
        border-left-color: var(--dsw-alias-state-error-primary);
        color: var(--dsw-alias-state-error-primary);
      }
      .dsp_noticeInfo { border-left-color: var(--dsw-alias-brand-primary); }
      .dsp_skeleton {
        height: 54px;
        margin: 4px 0;
        border-radius: 8px;
        background: var(--dsw-alias-bg-skeleton);
        animation: dsp_pulse 1.2s ease-in-out infinite;
      }
      @keyframes dsp_pulse { 50% { opacity: 0.35; } }
      .dsp_footer {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 20px 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .dsp_footerHint {
        flex: 1;
        min-width: 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 11.5px;
        line-height: 16px;
      }
      .dsp_action {
        flex: none;
        height: 26px;
        padding: 0 12px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .dsp_action:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .dsp_action:disabled { cursor: default; opacity: 0.55; }
      .dsp_action:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      @media (prefers-reduced-motion: reduce) {
        .dsp_spinner, .dsp_skeleton { animation: none; }
      }
      @media (max-width: 640px) {
        .dsp_backdrop { padding: 12px; }
        .dsp_dialog { max-height: 86vh; }
      }
    `

    /**
     * Add the panel stylesheet once for the page lifetime.
     * @returns a disposer that removes the element this call created.
     */
    function ensureStyle() {
      if (typeof document === 'undefined') return () => {}
      if (document.querySelector(STYLE_SELECTOR) !== null) return () => {}
      const tag = document.createElement('style')
      tag.setAttribute('data-dsh-shell-picker', '1')
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => {
        if (tag.parentNode !== null) tag.parentNode.removeChild(tag)
      }
    }

    /**
     * Resolve one API URL against the page so a directory prefix survives.
     * @param method - the API method name.
     * @param query - optional query parameters.
     * @returns the absolute URL string.
     */
    function apiUrl(method, query) {
      const base = typeof document !== 'undefined' && document.baseURI !== '' ? document.baseURI : window.location.href
      const url = new URL(`shell-picker/api/${method}`, base)
      if (query !== undefined) {
        for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
      }
      return url.toString()
    }

    /**
     * Parse one JSON response and attach its stable error code.
     * @param response - the fetch response.
     * @returns a promise for the parsed body.
     */
    async function readBody(response) {
      let body = {}
      try {
        const text = await response.text()
        body = text === '' ? {} : JSON.parse(text)
      } catch {
        body = {}
      }
      if (!response.ok || body.ok !== true) {
        const detail = body !== null && typeof body === 'object' && body.error !== undefined ? body.error : {}
        const failure = new Error(typeof detail.message === 'string' && detail.message !== '' ? detail.message : `HTTP ${response.status}`)
        failure.code = typeof detail.code === 'string' ? detail.code : 'http'
        throw failure
      }
      return body
    }

    /**
     * Localize a known API failure code and otherwise surface the host message.
     * @param failure - the thrown failure.
     * @param t - the namespace translator.
     * @returns display text.
     */
    function describeError(failure, t) {
      const code = failure !== null && typeof failure === 'object' ? failure.code : undefined
      if (code === 'not-detected') return t('notDetected')
      if (code === 'save-failed') return t('saveFailed')
      if (code === 'forbidden') return t('forbidden')
      return String(failure !== null && failure !== undefined && failure.message !== undefined ? failure.message : failure)
    }

    /**
     * GET one shell-picker API method.
     * @param method - method name.
     * @param query - optional query parameters.
     * @returns a promise for the parsed body.
     */
    async function apiGet(method, query) {
      const response = await fetch(apiUrl(method, query), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      return readBody(response)
    }

    /**
     * POST one shell-picker API method.
     * @param method - method name.
     * @param payload - JSON-serializable request body.
     * @returns a promise for the parsed body.
     */
    async function apiPost(method, payload) {
      const response = await fetch(apiUrl(method), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      return readBody(response)
    }

    /** The compact terminal glyph used by both triggers. */
    function terminalGlyph() {
      return h('svg', { className: 'dsp_chipIcon', viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M4.6 6.1 6.6 8l-2 1.9', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M8.6 10.2h3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    /** The small chevron after the chip label. */
    function chevronGlyph() {
      return h('svg', { className: 'dsp_chevron', viewBox: '0 0 16 16', width: 9, height: 9, 'aria-hidden': true },
        h('path', { d: 'M4 6l4 4 4-4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /** The dialog close glyph. */
    function closeGlyph() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    /**
     * One selectable shell row.
     * @param props - shell record, selection state, busy flag, and the pick handler.
     * @returns the row element.
     */
    function ShellRow(props) {
      const { shell, selected, busy, disabled, onPick, t } = props
      return h('button', {
        type: 'button',
        className: `dsp_row${selected ? ' dsp_rowSelected' : ''}`,
        role: 'radio',
        'aria-checked': selected,
        tabIndex: selected ? 0 : -1,
        disabled: disabled || busy,
        onClick: () => { onPick(shell.path) },
      },
      h('span', { className: `dsp_radio${selected ? ' dsp_radioOn' : ''}`, 'aria-hidden': true },
        selected ? h('span', { className: 'dsp_radioDot' }) : null),
      h('span', { className: 'dsp_rowBody' },
        h('span', { className: 'dsp_rowTitle' },
          h('span', null, shell.name),
          h('span', { className: `dsp_badge${selected ? ' dsp_badgeAccent' : ''}` },
            shell.dialect === 'bash' ? t('bashDialect') : t('powershellDialect')),
          selected ? h('span', { className: 'dsp_badge dsp_badgeAccent' }, t('selectedBadge')) : null),
        h('span', { className: 'dsp_rowDescription' },
          shell.version === null || shell.version === undefined ? null : `${t('version')} ${shell.version} \u00b7 `,
          h('span', { className: 'dsp_path' }, shell.path))),
      busy ? h('span', { className: 'dsp_spinner', 'aria-hidden': true }) : null)
    }

    /**
     * The detection and selection dialog, portaled into the document body.
     * @param props - locale translator, close callback, applied callback.
     * @returns the dialog element.
     */
    function ShellDialog(props) {
      const { t, onClose, onApplied } = props
      const [data, setData] = React.useState(null)
      const [status, setStatus] = React.useState('loading')
      const [error, setError] = React.useState('')
      const [scan, setScan] = React.useState(0)
      const [busyPath, setBusyPath] = React.useState('')
      const dialogRef = React.useRef(null)

      React.useEffect(() => {
        let alive = true
        setStatus('loading')
        setError('')
        apiGet('shells', { refresh: '1' })
          .then((body) => {
            if (!alive) return
            setData(body)
            setStatus('ready')
          })
          .catch((failure) => {
            if (!alive) return
            setStatus('failed')
            setError(describeError(failure, t))
          })
        return () => { alive = false }
      }, [scan, t])

      React.useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          onClose()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [onClose])

      React.useEffect(() => {
        if (dialogRef.current !== null) dialogRef.current.focus()
      }, [])

      /**
       * Keep Tab inside the open dialog so the page behind it stays inert.
       * @param event - the dialog keydown.
       */
      const trapTab = (event) => {
        if (event.key !== 'Tab') return
        const root = dialogRef.current
        if (root === null) return
        const items = Array.from(root.querySelectorAll(FOCUSABLE))
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }

      /**
       * Move focus between radio options with the arrow keys.
       * @param event - the radiogroup keydown.
       */
      const onRadioKeyDown = (event) => {
        const step = event.key === 'ArrowDown' || event.key === 'ArrowRight'
          ? 1
          : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0
        if (step === 0) return
        const radios = Array.from(event.currentTarget.querySelectorAll('[role="radio"]:not(:disabled)'))
        const index = radios.indexOf(document.activeElement)
        if (index < 0) return
        event.preventDefault()
        radios[(index + step + radios.length) % radios.length].focus()
      }

      const selectionPath = data !== null && data.selection !== undefined ? data.selection.path : ''
      const selectionDialect = data !== null && data.selection !== undefined ? data.selection.dialect : 'powershell'
      const selectionResolves = data === null || data.selectionResolves !== false
      const resolved = data !== null ? data.resolved : undefined
      const automaticSelected = selectionPath === '' || !selectionResolves

      const pick = async (path) => {
        if (busyPath !== '') return
        if (path === selectionPath) {
          onClose()
          return
        }
        setBusyPath(path === '' ? '__automatic__' : path)
        setError('')
        try {
          await apiPost('select', { path })
          onApplied()
        } catch (failure) {
          setError(describeError(failure, t))
          setBusyPath('')
        }
      }

      const notices = []
      const options = []
      if (status === 'loading') {
        notices.push(h('div', { key: 'skeleton-1', className: 'dsp_skeleton' }))
        notices.push(h('div', { key: 'skeleton-2', className: 'dsp_skeleton' }))
        notices.push(h('div', { key: 'scanning', className: 'dsp_notice dsp_noticeInfo' }, t('scanning')))
      } else if (status === 'failed') {
        notices.push(h('div', { key: 'error', className: 'dsp_notice dsp_noticeError' },
          `${t('detectFailed')} ${error}`))
        notices.push(h('div', { key: 'retry', style: { padding: '4px 8px' } },
          h('button', {
            type: 'button',
            className: 'dsp_action',
            onClick: () => { setScan((value) => value + 1) },
          }, t('retry'))))
      } else {
        const shells = Array.isArray(data.shells) ? data.shells : []
        if (!selectionResolves) {
          notices.push(h('div', { key: 'missing', className: 'dsp_notice' }, t('missingSelection')))
        }
        options.push(h('div', { key: 'automatic-label', className: 'dsp_groupLabel' }, t('automatic')))
        options.push(h('button', {
          key: 'automatic',
          type: 'button',
          className: `dsp_row${automaticSelected ? ' dsp_rowSelected' : ''}`,
          role: 'radio',
          'aria-checked': automaticSelected,
          tabIndex: automaticSelected ? 0 : -1,
          disabled: busyPath !== '',
          onClick: () => { void pick('') },
        },
        h('span', { className: `dsp_radio${automaticSelected ? ' dsp_radioOn' : ''}`, 'aria-hidden': true },
          automaticSelected ? h('span', { className: 'dsp_radioDot' }) : null),
        h('span', { className: 'dsp_rowBody' },
          h('span', { className: 'dsp_rowTitle' },
            h('span', null, t('automatic')),
            h('span', { className: 'dsp_badge' }, t('automaticBadge')),
            automaticSelected ? h('span', { className: 'dsp_badge dsp_badgeAccent' }, t('selectedBadge')) : null),
          h('span', { className: 'dsp_rowDescription' }, t('automaticDescription')),
          h('span', { className: 'dsp_rowDescription dsp_path' },
            resolved !== undefined && resolved !== null && resolved.path !== ''
              ? resolved.path
              : t('resolvedAtRunTime'))),
        busyPath === '__automatic__' ? h('span', { className: 'dsp_spinner', 'aria-hidden': true }) : null))
        options.push(h('div', { key: 'detected-label', className: 'dsp_groupLabel' }, t('detected')))
        if (shells.length === 0) {
          notices.push(h('div', { key: 'empty', className: 'dsp_notice' }, t('empty')))
        }
        for (const shell of shells) {
          options.push(h(ShellRow, {
            key: shell.path,
            shell,
            selected: !automaticSelected && selectionPath !== '' && shell.path.toLowerCase() === selectionPath.toLowerCase(),
            busy: busyPath === shell.path,
            disabled: busyPath !== '',
            onPick: (path) => { void pick(path) },
            t,
          }))
        }
        if (!automaticSelected && selectionDialect === 'bash') {
          notices.push(h('div', { key: 'bash-hint', className: 'dsp_notice dsp_noticeInfo' }, t('bashHint')))
        }
        if (error !== '') {
          notices.push(h('div', { key: 'save-error', className: 'dsp_notice dsp_noticeError' }, error))
        }
      }

      const body = status === 'ready'
        ? h('div', { className: 'dsp_body' },
          notices,
          h('div', { role: 'radiogroup', 'aria-label': t('title'), onKeyDown: onRadioKeyDown }, options))
        : h('div', { className: 'dsp_body' }, notices)

      const dialog = h('div', {
        ref: dialogRef,
        className: 'dsp_dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'dsp_title',
        tabIndex: -1,
        onKeyDown: trapTab,
      },
      h('div', { className: 'dsp_header' },
        h('div', { className: 'dsp_headerText' },
          h('h2', { className: 'dsp_title', id: 'dsp_title' }, t('title')),
          h('p', { className: 'dsp_subtitle' }, t('subtitle'))),
        h('button', {
          type: 'button',
          className: 'dsp_close',
          'aria-label': t('close'),
          title: t('close'),
          onClick: onClose,
        }, closeGlyph())),
      body,
      h('div', { className: 'dsp_footer' },
        h('span', { className: 'dsp_footerHint' }, t('applyHint')),
        h('button', {
          type: 'button',
          className: 'dsp_action',
          disabled: status === 'loading' || busyPath !== '',
          onClick: () => { setScan((value) => value + 1) },
        }, t('rescan'))))

      return h('div', {
        className: 'dsp_backdrop',
        onClick: (event) => { if (event.target === event.currentTarget) onClose() },
      }, dialog)
    }

    /** Shared shell-state store so both triggers agree about the current shell. */
    const shellState = { snapshot: undefined, loading: false, listeners: new Set() }

    /** Notify every mounted trigger after the store changes. */
    function emitShellState() {
      for (const listener of shellState.listeners) listener()
    }

    /** Fetch the current state once; later calls refresh every trigger together. */
    function reloadShellState() {
      if (shellState.loading) return
      shellState.loading = true
      apiGet('state').then((body) => {
        shellState.snapshot = body
        shellState.loading = false
        emitShellState()
      }).catch(() => {
        shellState.snapshot = null
        shellState.loading = false
        emitShellState()
      })
    }

    /**
     * Subscribe one trigger to the shared store.
     * @param listener - re-render callback.
     * @returns the unsubscribe function.
     */
    function subscribeShellState(listener) {
      shellState.listeners.add(listener)
      if (shellState.snapshot === undefined && !shellState.loading) reloadShellState()
      return () => {
        shellState.listeners.delete(listener)
      }
    }

    /**
     * Read the shared shell state.
     * @returns `{ state, reload }`; state stays undefined while loading and null after a failure.
     */
    function useShellState() {
      const state = React.useSyncExternalStore(subscribeShellState, () => shellState.snapshot)
      return { state, reload: reloadShellState }
    }

    /**
     * Focusable trigger shared by both entry points.
     * @param props - translator, open callback, and ref.
     * @returns the trigger element.
     */
    function ChipTrigger(props) {
      const { t, state, onOpen, buttonRef } = props
      const resolved = state !== undefined && state !== null ? state.resolved : undefined
      const label = resolved !== undefined && resolved !== null && resolved.name !== undefined && resolved.name !== ''
        ? resolved.name
        : t('title')
      const title = resolved !== undefined && resolved !== null
        ? `${t('chipTitle')}\n${resolved.path === '' ? t('resolvedAtRunTime') : resolved.path}`
        : t('chipTitle')
      return h('button', {
        ref: buttonRef,
        type: 'button',
        className: 'dsp_chip',
        title,
        'aria-label': `${t('chipTitle')}: ${label}`,
        'aria-haspopup': 'dialog',
        onClick: onOpen,
      },
      h('span', { className: 'dsp_chipPrefix' }, t('shellWord')),
      h('span', { className: 'dsp_chipDivider', 'aria-hidden': true }, '\u00b7'),
      terminalGlyph(),
      h('span', { className: 'dsp_chipLabel' }, label),
      chevronGlyph())
    }

    /**
     * The composer-dock entry: a labeled chip that opens the dialog.
     * @param props - locale translator.
     * @returns the chip with an optional portaled dialog.
     */
    function ShellChip(props) {
      const { t } = props
      const { state, reload } = useShellState()
      const [open, setOpen] = React.useState(false)
      const triggerRef = React.useRef(null)

      if (state === undefined || state === null) return null

      const close = () => {
        setOpen(false)
        window.requestAnimationFrame(() => {
          if (triggerRef.current !== null) triggerRef.current.focus()
        })
      }

      return h(React.Fragment, null,
        h(ChipTrigger, { t, state, onOpen: () => setOpen(true), buttonRef: triggerRef }),
        open
          ? ReactDOM.createPortal(h(ShellDialog, {
            t,
            onClose: close,
            onApplied: () => {
              setOpen(false)
              reload()
              window.requestAnimationFrame(() => {
                if (triggerRef.current !== null) triggerRef.current.focus()
              })
            },
          }), document.body)
          : null)
    }

    /**
     * The sidebar-foot entry: an icon-only trigger available without a Session.
     * @param props - locale translator.
     * @returns the icon button with an optional portaled dialog.
     */
    function ShellFooterButton(props) {
      const { t } = props
      const { state, reload } = useShellState()
      const [open, setOpen] = React.useState(false)
      const triggerRef = React.useRef(null)

      if (state === undefined || state === null) return null

      const resolved = state.resolved
      const label = resolved !== undefined && resolved !== null && resolved.name !== undefined && resolved.name !== ''
        ? resolved.name
        : t('title')
      const close = () => {
        setOpen(false)
        window.requestAnimationFrame(() => {
          if (triggerRef.current !== null) triggerRef.current.focus()
        })
      }

      return h(React.Fragment, null,
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'dsp_footerBtn',
          title: `${t('chipTitle')}: ${label}`,
          'aria-label': `${t('chipTitle')}: ${label}`,
          'aria-haspopup': 'dialog',
          onClick: () => setOpen(true),
        }, terminalGlyph()),
        open
          ? ReactDOM.createPortal(h(ShellDialog, {
            t,
            onClose: close,
            onApplied: () => {
              setOpen(false)
              reload()
              window.requestAnimationFrame(() => {
                if (triggerRef.current !== null) triggerRef.current.focus()
              })
            },
          }), document.body)
          : null)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ensureStyle(), 'shell-picker: stylesheet')
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'shell-picker: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'shell-picker',
          order: 2,
        }, (props) => h(ShellChip, { ...props, t })))
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'shell-picker',
          order: 2,
          label: () => t('title'),
        }, (props) => h(ShellFooterButton, { ...props, t })))
      },
    }
  },
})
