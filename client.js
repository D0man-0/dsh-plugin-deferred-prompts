/**
 * Deferred prompts, browser half.
 *
 * - `conversation.session.header.actions` hosts a bookmark trigger that toggles
 *   one floating window (the same frame behaviour as the subagent and job
 *   windows: drag, resize, maximize, close, remembered geometry).
 * - `shell.overlay` hosts that window. It keeps a personal list of prompts you
 *   do not want to forget; each entry sends to the chat in the main view with
 *   one click through the Session's own prompt path (`beginSubmission` +
 *   `prompt`), so the message arrives exactly like a typed one. Sending removes
 *   the entry and offers a short undo.
 *
 * The list lives in the browser's local storage, so it survives reloads and
 * restarts. Nothing is sent anywhere except the prompt you explicitly send.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-deferred-prompts',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement
    const Fragment = React.Fragment

    const NS = 'deferredPrompts'
    const STYLE_KEY = 'dsh-plugin-deferred-prompts/prompts.css'
    const STORAGE_KEY = 'dsh-plugin-deferred-prompts/state/v1'

    const MIN_WIDTH = 320
    const MIN_HEIGHT = 260
    const EDGE = 20
    const NOTICE_MS = 8000

    // ---------------------------------------------------------------- copy

    const en = {
      'trigger.aria': 'Deferred prompts',
      'trigger.hint': 'Open the deferred prompts window',
      'window.title': 'Deferred prompts',
      'window.resize': 'Resize window',
      'action.close': 'Close window',
      'action.maximize': 'Maximize window',
      'action.restore': 'Restore window size',
      'action.send': 'Send',
      'action.edit': 'Edit',
      'action.delete': 'Delete',
      'action.save': 'Save',
      'action.cancel': 'Cancel',
      'action.add': 'Add prompt',
      'action.undo': 'Undo',
      'placeholder.add': 'Write a prompt to keep for later…',
      'placeholder.edit': 'Edit the prompt…',
      'editor.editing': 'Editing a saved prompt',
      'empty.title': 'No deferred prompts yet',
      'empty.hint': 'Write a prompt below to keep it for later.',
      'notice.sent': 'Prompt sent to the chat.',
      'notice.noChat': 'Open a chat to send this prompt.',
      'notice.failed': 'Could not send: {error}',
      'count': '{count} saved',
    }

    const ru = {
      'trigger.aria': 'Отложенные промпты',
      'trigger.hint': 'Открыть окно отложенных промптов',
      'window.title': 'Отложенные промпты',
      'window.resize': 'Изменить размер окна',
      'action.close': 'Закрыть окно',
      'action.maximize': 'Развернуть окно',
      'action.restore': 'Вернуть размер окна',
      'action.send': 'Отправить',
      'action.edit': 'Изменить',
      'action.delete': 'Удалить',
      'action.save': 'Сохранить',
      'action.cancel': 'Отмена',
      'action.add': 'Добавить',
      'action.undo': 'Вернуть',
      'placeholder.add': 'Напишите промпт, который не хотите забыть…',
      'placeholder.edit': 'Измените промпт…',
      'editor.editing': 'Редактирование сохранённого промпта',
      'empty.title': 'Отложенных промптов пока нет',
      'empty.hint': 'Напишите промпт ниже, чтобы сохранить его на потом.',
      'notice.sent': 'Промпт отправлен в чат.',
      'notice.noChat': 'Откройте чат, чтобы отправить этот промпт.',
      'notice.failed': 'Не удалось отправить: {error}',
      'count': 'сохранено: {count}',
    }

    const zh = {
      'trigger.aria': '延迟提示词',
      'trigger.hint': '打开延迟提示词窗口',
      'window.title': '延迟提示词',
      'window.resize': '调整窗口大小',
      'action.close': '关闭窗口',
      'action.maximize': '最大化窗口',
      'action.restore': '恢复窗口大小',
      'action.send': '发送',
      'action.edit': '编辑',
      'action.delete': '删除',
      'action.save': '保存',
      'action.cancel': '取消',
      'action.add': '添加',
      'action.undo': '撤销',
      'placeholder.add': '写下不想忘记的提示词…',
      'placeholder.edit': '编辑提示词…',
      'editor.editing': '正在编辑已保存的提示词',
      'empty.title': '还没有延迟提示词',
      'empty.hint': '在下方写下提示词，留待以后使用。',
      'notice.sent': '提示词已发送到对话。',
      'notice.noChat': '请先打开一个对话再发送。',
      'notice.failed': '发送失败：{error}',
      'count': '已保存：{count}',
    }

    // --------------------------------------------------------------- styles

    const CSS = `
.dfp-trigger{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dfp-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-trigger[data-open]{background:var(--dsw-alias-button-ghost-active-fill);color:var(--dsw-alias-label-primary)}
.dfp-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-glyph{display:block;width:16px;height:16px}
.dfp-badge{position:absolute;top:0;right:0;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-on-color);font-size:10px;font-weight:600;line-height:14px;text-align:center;font-variant-numeric:tabular-nums}
.dfp-layer{position:absolute;inset:0;pointer-events:none}
.dfp-window{position:absolute;display:flex;flex-direction:column;box-sizing:border-box;min-width:280px;min-height:220px;overflow:hidden;pointer-events:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-base);box-shadow:0 24px 64px var(--dsw-alias-bg-mask-1),0 4px 16px var(--dsw-alias-bg-mask-2)}
.dfp-window[data-maximized]{border-radius:12px}
.dfp-titlebar{display:flex;flex:none;align-items:center;gap:8px;height:36px;padding:0 4px 0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);cursor:grab;user-select:none;touch-action:none}
.dfp-titlebar:active{cursor:grabbing}
.dfp-window[data-maximized] .dfp-titlebar,.dfp-window[data-maximized] .dfp-titlebar:active{cursor:default}
.dfp-title{flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}
.dfp-title-sub{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.dfp-spacer{flex:1;min-width:8px}
.dfp-win-btn{display:inline-flex;flex:none;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dfp-win-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-win-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-body{display:flex;flex:1;flex-direction:column;min-height:0}
.dfp-notice{display:flex;flex:none;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dfp-notice[data-kind=error]{color:var(--dsw-alias-state-error-primary)}
.dfp-notice[data-kind=sent]{color:var(--dsw-alias-state-success-primary)}
.dfp-link{margin-left:auto;padding:2px 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-link);font:inherit;font-size:12px;cursor:pointer}
.dfp-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dfp-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 10px}
.dfp-card{box-sizing:border-box;margin-bottom:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.dfp-card:last-child{margin-bottom:0}
.dfp-card[data-editing]{border-color:var(--dsw-alias-state-business-primary)}
.dfp-text{max-height:180px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}
.dfp-card-actions{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;margin-top:8px}
.dfp-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.dfp-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-btn:disabled{opacity:.5;cursor:default}
.dfp-btn-primary{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-on-color)}
.dfp-btn-primary:hover{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-on-color);filter:brightness(1.08)}
.dfp-btn-danger:hover{color:var(--dsw-alias-state-error-primary)}
.dfp-btn .dfp-glyph{width:14px;height:14px}
.dfp-empty{padding:18px 12px;text-align:center;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.dfp-empty strong{display:block;margin-bottom:3px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.dfp-editor{display:flex;flex:none;flex-direction:column;gap:6px;padding:8px 10px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dfp-editing-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-state-business-primary)}
.dfp-textarea{box-sizing:border-box;width:100%;min-height:64px;max-height:200px;resize:vertical;padding:8px 9px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:18px}
.dfp-textarea:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-1px}
.dfp-editor-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.dfp-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none}
.dfp-resize::after{content:'';position:absolute;right:4px;bottom:4px;width:7px;height:7px;border-right:1.5px solid var(--dsw-alias-label-dimmed);border-bottom:1.5px solid var(--dsw-alias-label-dimmed);border-radius:0 0 2px 0}
`

    /** Mount the stylesheet once for any number of entries. */
    function ensureStyles() {
      if (typeof document === 'undefined') return null
      if (document.querySelector(`style[data-plugin-css="${STYLE_KEY}"]`) !== null) return null
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-plugin-deferred-prompts'
      tag.dataset.pluginCss = STYLE_KEY
      tag.textContent = CSS
      document.head.appendChild(tag)
      return tag
    }

    // -------------------------------------------------------------- helpers

    function clamp(value, low, high) {
      return Math.min(Math.max(value, low), Math.max(low, high))
    }

    /** The Session the main view shows (the one a sent prompt should reach). */
    function currentChatId(byId) {
      if (byId === undefined || byId === null) return undefined
      for (const id of Object.keys(byId)) {
        const row = byId[id]
        if (row !== undefined && row !== null && (row.retainedBy?.mainView ?? 0) > 0) return id
      }
      return undefined
    }

    let idCounter = 0
    function newPromptId() {
      idCounter += 1
      return `p-${Date.now().toString(36)}-${idCounter}`
    }

    function emptyFrame() {
      return { open: false, x: 0, y: 0, width: 0, height: 0, maximized: false }
    }

    /** First-open geometry: a top-right box that fits the current viewport. */
    function defaultFrame() {
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const margin = 8
      const width = Math.min(440, Math.max(300, viewportWidth - margin * 2))
      const height = Math.min(540, Math.max(240, viewportHeight - margin * 2))
      const x = Math.max(margin, viewportWidth - width - EDGE)
      const y = Math.max(margin, EDGE)
      return { x, y, width, height, maximized: viewportWidth < 620 }
    }

    // ------------------------------------------------------------- storage

    /** Read the saved prompts and window geometry; anything malformed is dropped. */
    function loadState() {
      const fallback = { prompts: [], window: emptyFrame() }
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return fallback
        const parsed = JSON.parse(raw)
        const prompts = []
        if (Array.isArray(parsed?.prompts)) {
          for (const entry of parsed.prompts) {
            if (entry === null || typeof entry !== 'object') continue
            if (typeof entry.id !== 'string' || typeof entry.text !== 'string') continue
            if (entry.text.trim() === '') continue
            prompts.push({
              id: entry.id,
              text: entry.text,
              createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now(),
            })
          }
        }
        const frame = parsed?.window ?? {}
        const width = Number.isFinite(frame.width) && frame.width > 0 ? frame.width : 0
        const height = Number.isFinite(frame.height) && frame.height > 0 ? frame.height : 0
        return {
          prompts,
          window: {
            // A restored "open" without a real frame would mount a zero-size box.
            open: frame.open === true && width > 0 && height > 0,
            x: Number.isFinite(frame.x) ? frame.x : 0,
            y: Number.isFinite(frame.y) ? frame.y : 0,
            width,
            height,
            maximized: frame.maximized === true,
          },
        }
      } catch (_unavailable) {
        return fallback
      }
    }

    function saveState(state) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          prompts: state.prompts.map(prompt => ({ id: prompt.id, text: prompt.text, createdAt: prompt.createdAt })),
          window: state.window,
        }))
      } catch (_unavailable) {
        // Storage full or disabled: the list stays for this page only.
      }
    }

    /** Observable snapshot of the prompts and the window frame. */
    function createStore(initial) {
      let snapshot = initial
      let saveTimer
      const listeners = new Set()
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        set(next) {
          if (next === snapshot) return
          snapshot = next
          for (const listener of Array.from(listeners)) listener()
          if (saveTimer !== undefined) clearTimeout(saveTimer)
          saveTimer = setTimeout(() => { saveState(snapshot) }, 150)
        },
      }
    }

    // ------------------------------------------------------------ operations

    /**
     * Prompt and window operations shared by the trigger and the window.
     * @param {any} ctx - client root context (sessions).
     * @param {{getSnapshot: () => any, set: (next: any) => void}} store - state store.
     */
    function createApi(ctx, store) {
      const read = () => store.getSnapshot()
      const setWindow = patch => store.set({ ...read(), window: { ...read().window, ...patch } })

      const open = () => {
        const state = read()
        const geometry = state.window.width > 0 && state.window.height > 0 ? {} : defaultFrame()
        store.set({ ...state, window: { ...state.window, ...geometry, open: true } })
      }

      const close = () => {
        if (!read().window.open) return
        setWindow({ open: false })
      }

      const toggle = () => {
        if (read().window.open) close()
        else open()
      }

      const addPrompt = (text) => {
        const prompt = { id: newPromptId(), text, createdAt: Date.now() }
        const state = read()
        store.set({ ...state, prompts: [prompt, ...state.prompts] })
        return prompt
      }

      const updatePrompt = (id, text) => {
        const state = read()
        if (state.prompts.every(prompt => prompt.id !== id)) return
        store.set({
          ...state,
          prompts: state.prompts.map(prompt => (prompt.id === id ? { ...prompt, text } : prompt)),
        })
      }

      const removePrompt = (id) => {
        const state = read()
        if (state.prompts.every(prompt => prompt.id !== id)) return
        store.set({ ...state, prompts: state.prompts.filter(prompt => prompt.id !== id) })
      }

      const restorePrompt = (prompt) => {
        if (prompt === undefined || prompt === null) return
        const state = read()
        if (state.prompts.some(existing => existing.id === prompt.id)) return
        store.set({ ...state, prompts: [prompt, ...state.prompts] })
      }

      /**
       * Send one prompt into a Session through the same path the composer uses:
       * register the local echo, then call the Session's prompt with its request
       * id. Queue mode appends a turn instead of interrupting the running one.
       * @param {string | undefined} sessionId - target Session.
       * @param {string} text - prompt text.
       * @returns {Promise<{ok: true} | {ok: false, code: string, error?: string}>}
       */
      const sendPrompt = async (sessionId, text) => {
        if (typeof text !== 'string' || text.trim() === '') return { ok: false, code: 'empty' }
        if (sessionId === undefined || sessionId === null) return { ok: false, code: 'no-chat' }
        let binding
        try {
          binding = ctx.sessions.binding(sessionId)
        } catch (_unavailable) {
          binding = undefined
        }
        const session = binding?.session
        if (session === undefined || session === null) return { ok: false, code: 'no-chat' }
        let submission
        try {
          submission = session.beginSubmission({ mode: 'queue', text, attachments: [] })
        } catch (error) {
          return { ok: false, code: 'failed', error: String(error?.message ?? error) }
        }
        try {
          const result = await session.prompt([{ type: 'text', text }], 'queue', undefined, submission.requestId)
          if (result !== undefined && result !== null && result.ok === false) {
            try { submission.abandon() } catch (_alreadySettled) {}
            const message = result.error?.message ?? result.error?.code ?? ''
            return { ok: false, code: 'failed', error: String(message) }
          }
          return { ok: true }
        } catch (error) {
          try { submission.abandon() } catch (_alreadySettled) {}
          return { ok: false, code: 'failed', error: String(error?.message ?? error) }
        }
      }

      return { open, close, toggle, addPrompt, updatePrompt, removePrompt, restorePrompt, sendPrompt, setWindow }
    }

    // ---------------------------------------------------------------- icons

    function IconBookmark() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M4.2 2.4h7.6c.6 0 1 .4 1 1v10.2l-4.8-3-4.8 3V3.4c0-.6.4-1 1-1z' }),
      )
    }

    function IconSend() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M2.4 8.2 13.6 2.6 10.2 13.4 7.4 8.9z' }),
        h('path', { d: 'M7.4 8.9 13.6 2.6' }),
      )
    }

    function IconPencil() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M10.2 2.6l3.2 3.2-7.6 7.6-3.8.6.6-3.8z' }),
      )
    }

    function IconTrash() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M3.4 4.6h9.2M6.2 4.6V3.2h3.6v1.4M4.9 4.6l.5 8.2h5.2l.5-8.2M6.8 6.9v4M9.2 6.9v4' }),
      )
    }

    function IconClose() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8' }),
      )
    }

    function IconMaximize() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M6.2 3.4H3.4v2.8M9.8 12.6h2.8V9.8' }),
      )
    }

    function IconRestore() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M3.4 6h2.6V3.4M12.6 10H10v2.6' }),
      )
    }

    // -------------------------------------------------------------- the body

    /**
     * Prompt list plus the editor. Sending runs `api.sendPrompt` against the
     * chat in the main view; on success the entry leaves the list and the
     * notice keeps it for a short undo.
     */
    function PromptsBody(props) {
      const { prompts, chatId, api, t } = props
      const [draft, setDraft] = useState('')
      const [editingId, setEditingId] = useState(null)
      const [sendingId, setSendingId] = useState(null)
      const [notice, setNotice] = useState(null)
      const editorRef = useRef(null)

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => { setNotice(null) }, NOTICE_MS)
        return () => { clearTimeout(timer) }
      }, [notice])

      const startEdit = (prompt) => {
        setEditingId(prompt.id)
        setDraft(prompt.text)
        setNotice(null)
        const editor = editorRef.current
        if (editor !== null) {
          editor.focus()
          if (typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' })
        }
      }

      const cancelEdit = () => {
        setEditingId(null)
        setDraft('')
      }

      const saveDraft = () => {
        const text = draft.trim()
        if (text === '') return
        if (editingId === null) api.addPrompt(text)
        else api.updatePrompt(editingId, text)
        setEditingId(null)
        setDraft('')
        setNotice(null)
      }

      const send = async (prompt) => {
        if (sendingId !== null) return
        setSendingId(prompt.id)
        setNotice(null)
        const result = await api.sendPrompt(chatId, prompt.text)
        setSendingId(null)
        if (!result.ok) {
          setNotice({
            kind: 'error',
            text: result.code === 'no-chat' ? t('notice.noChat') : t('notice.failed', { error: result.error ?? '' }),
          })
          return
        }
        api.removePrompt(prompt.id)
        setNotice({ kind: 'sent', text: t('notice.sent'), undo: prompt })
      }

      const undo = () => {
        if (notice !== null && notice.undo !== undefined) api.restorePrompt(notice.undo)
        setNotice(null)
      }

      const onEditorKeyDown = (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          saveDraft()
        } else if (event.key === 'Escape' && editingId !== null) {
          event.preventDefault()
          cancelEdit()
        }
      }

      return h('div', { className: 'dfp-body' },
        notice === null
          ? null
          : h('div', { className: 'dfp-notice', 'data-kind': notice.kind, role: 'status' },
            h('span', null, notice.text),
            notice.undo === undefined
              ? null
              : h('button', { type: 'button', className: 'dfp-link', onClick: undo }, t('action.undo'))),
        h('div', { className: 'dfp-list' },
          prompts.length === 0
            ? h('div', { className: 'dfp-empty' },
              h('strong', null, t('empty.title')),
              t('empty.hint'))
            : prompts.map(prompt => h('article', {
              key: prompt.id,
              className: 'dfp-card',
              'data-editing': editingId === prompt.id ? '' : undefined,
            },
              h('div', { className: 'dfp-text' }, prompt.text),
              h('div', { className: 'dfp-card-actions' },
                h('button', {
                  type: 'button',
                  className: 'dfp-btn',
                  title: t('action.edit'),
                  onClick: () => { startEdit(prompt) },
                }, h(IconPencil), t('action.edit')),
                h('button', {
                  type: 'button',
                  className: 'dfp-btn dfp-btn-danger',
                  title: t('action.delete'),
                  onClick: () => { api.removePrompt(prompt.id); if (editingId === prompt.id) cancelEdit() },
                }, h(IconTrash), t('action.delete')),
                h('button', {
                  type: 'button',
                  className: 'dfp-btn dfp-btn-primary',
                  title: t('action.send'),
                  disabled: sendingId === prompt.id,
                  onClick: () => { void send(prompt) },
                }, h(IconSend), t('action.send')))))),
        h('div', { className: 'dfp-editor' },
          editingId === null ? null : h('div', { className: 'dfp-editing-hint' }, t('editor.editing')),
          h('textarea', {
            ref: editorRef,
            className: 'dfp-textarea',
            value: draft,
            rows: 3,
            placeholder: editingId === null ? t('placeholder.add') : t('placeholder.edit'),
            'aria-label': editingId === null ? t('placeholder.add') : t('placeholder.edit'),
            onChange: event => { setDraft(event.target.value) },
            onKeyDown: onEditorKeyDown,
          }),
          h('div', { className: 'dfp-editor-foot' },
            editingId === null
              ? null
              : h('button', { type: 'button', className: 'dfp-btn', onClick: cancelEdit }, t('action.cancel')),
            h('button', {
              type: 'button',
              className: 'dfp-btn dfp-btn-primary',
              disabled: draft.trim() === '',
              onClick: saveDraft,
            }, editingId === null ? t('action.add') : t('action.save')))))
    }

    // -------------------------------------------------------------- the frame

    /** The floating frame: drag, resize, maximize, close; body below. */
    function PromptsWindow(props) {
      const { state, chatId, api, t } = props
      const { prompts } = state
      const frame = state.window
      const rootRef = useRef(null)
      const box = useRef({ x: frame.x, y: frame.y, w: frame.width, h: frame.height })
      const gesture = useRef(null)
      const maximized = frame.maximized === true

      // Keep the frame reachable when the application window shrinks.
      useEffect(() => {
        const fit = () => {
          const root = rootRef.current
          if (root === null || maximized) return
          const viewportWidth = window.innerWidth
          const viewportHeight = window.innerHeight
          const w = Math.min(box.current.w, Math.max(280, viewportWidth - 16))
          const hgt = Math.min(box.current.h, Math.max(200, viewportHeight - 16))
          const x = clamp(box.current.x, 8 - w + 140, Math.max(8, viewportWidth - 140))
          const y = clamp(box.current.y, 0, Math.max(0, viewportHeight - 44))
          box.current = { x, y, w, h: hgt }
          root.style.left = `${x}px`
          root.style.top = `${y}px`
          root.style.width = `${w}px`
          root.style.height = `${hgt}px`
        }
        fit()
        window.addEventListener('resize', fit)
        return () => window.removeEventListener('resize', fit)
      }, [maximized])

      const fromControl = event => {
        const target = event.target
        return target !== null && typeof target.closest === 'function' && target.closest('button') !== null
      }

      const beginGesture = (kind, event) => {
        if (event.button !== 0) return
        if (fromControl(event)) return
        if (maximized) return
        if (rootRef.current === null) return
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = {
          kind,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          box: { ...box.current },
        }
      }

      const moveGesture = (event) => {
        const active = gesture.current
        if (active === null || active.pointerId !== event.pointerId) return
        const root = rootRef.current
        if (root === null) return
        const dx = event.clientX - active.startX
        const dy = event.clientY - active.startY
        const viewportWidth = window.innerWidth
        const viewportHeight = window.innerHeight
        if (active.kind === 'move') {
          const x = clamp(active.box.x + dx, -active.box.w + 140, viewportWidth - 140)
          const y = clamp(active.box.y + dy, 0, Math.max(0, viewportHeight - 44))
          box.current.x = x
          box.current.y = y
          root.style.left = `${x}px`
          root.style.top = `${y}px`
          return
        }
        const w = clamp(active.box.w + dx, MIN_WIDTH, viewportWidth - box.current.x - 8)
        const hgt = clamp(active.box.h + dy, MIN_HEIGHT, viewportHeight - box.current.y - 8)
        box.current.w = w
        box.current.h = hgt
        root.style.width = `${w}px`
        root.style.height = `${hgt}px`
      }

      const endGesture = (event) => {
        const active = gesture.current
        if (active === null || active.pointerId !== event.pointerId) return
        gesture.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        api.setWindow({ x: box.current.x, y: box.current.y, width: box.current.w, height: box.current.h })
      }

      const toggleMaximize = () => {
        api.setWindow({ maximized: !maximized })
      }

      return h('div', {
        ref: rootRef,
        className: 'dfp-window',
        role: 'dialog',
        'aria-label': t('window.title'),
        'data-maximized': maximized ? '' : undefined,
        style: maximized
          ? { left: 8, top: 8, width: 'calc(100% - 16px)', height: 'calc(100% - 16px)', zIndex: 60 }
          : {
            left: box.current.x,
            top: box.current.y,
            width: box.current.w,
            height: box.current.h,
            zIndex: 60,
          },
      },
        h('div', {
          className: 'dfp-titlebar',
          onPointerDown: event => beginGesture('move', event),
          onPointerMove: moveGesture,
          onPointerUp: endGesture,
          onPointerCancel: endGesture,
          onDoubleClick: (event) => {
            if (fromControl(event)) return
            toggleMaximize()
          },
        },
          h('span', { className: 'dfp-title' }, t('window.title')),
          prompts.length === 0
            ? null
            : h('span', { className: 'dfp-title-sub' }, t('count', { count: prompts.length })),
          h('span', { className: 'dfp-spacer' }),
          h('button', {
            type: 'button',
            className: 'dfp-win-btn',
            title: maximized ? t('action.restore') : t('action.maximize'),
            'aria-label': maximized ? t('action.restore') : t('action.maximize'),
            onClick: toggleMaximize,
          }, h(maximized ? IconRestore : IconMaximize)),
          h('button', {
            type: 'button',
            className: 'dfp-win-btn',
            title: t('action.close'),
            'aria-label': t('action.close'),
            onClick: () => { api.close() },
          }, h(IconClose))),
        h(PromptsBody, { prompts, chatId, api, t }),
        maximized ? null : h('div', {
          className: 'dfp-resize',
          role: 'presentation',
          title: t('window.resize'),
          onPointerDown: event => beginGesture('resize', event),
          onPointerMove: moveGesture,
          onPointerUp: endGesture,
          onPointerCancel: endGesture,
        }))
    }

    /** Overlay entry: the window while it is open, pointed at the main-view chat. */
    function PromptsLayer(props) {
      const { api, t, usePrompts, useSessions } = props
      const state = usePrompts(value => value)
      const chatId = useSessions(value => currentChatId(value.byId))
      if (state.window.open !== true) return null
      return h('div', { className: 'dfp-layer', style: { pointerEvents: 'none' } },
        h(PromptsWindow, { state, chatId, api, t }))
    }

    /** Header trigger: opens or closes the deferred prompts window. */
    function PromptsAction(props) {
      const { t, api, usePrompts } = props
      const state = usePrompts(value => value)
      const open = state.window.open === true
      const count = state.prompts.length
      return h('button', {
        type: 'button',
        className: 'dfp-trigger',
        'data-open': open ? '' : undefined,
        'aria-pressed': open,
        'aria-label': t('trigger.aria'),
        title: t('trigger.hint'),
        onClick: () => { api.toggle() },
      },
        h(IconBookmark),
        count > 0 ? h('span', { className: 'dfp-badge' }, count > 9 ? '9+' : String(count)) : null)
    }

    // ------------------------------------------------------------------ plugin

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        ctx.effect(() => {
          const tag = ensureStyles()
          return () => {
            tag?.remove()
          }
        }, 'deferred-prompts: styles')
        ctx.effect(() => ctx.locale.register(NS, { en, ru, zh }), 'deferred-prompts: dictionaries')

        const store = createStore(loadState())
        const api = createApi(ctx, store)

        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'deferred-prompts',
          order: 16,
          locale: NS,
          inject: () => ({ api, hooks: { prompts: store } }),
        }, PromptsAction))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'deferred-prompts',
          order: 42,
          locale: NS,
          inject: () => ({ api, hooks: { prompts: store } }),
        }, PromptsLayer))
      },
    }
  },
})
