/**
 * Deferred prompts, browser half.
 *
 * - `conversation.session.header.actions` hosts a bookmark trigger that toggles
 *   the floating window of its own chat (drag, resize, maximize, close,
 *   remembered geometry per chat).
 * - `shell.overlay` hosts the current chat's window: a shared list of prompts
 *   you do not want to forget, ordered as a queue (oldest first, newest at the
 *   bottom). Switching chats hides the previous chat's window and shows the
 *   current chat's own window. Each entry sends to the chat in the main view
 *   with one click; plain text goes through the Session prompt path
 *   (`beginSubmission` + `prompt`), while a line starting with `/` is routed
 *   through the composer's own submit so commands execute like typed ones.
 * - Typing `/` at the start of the draft or `@` anywhere offers the same
 *   candidates the composer offers (host slash commands, files, folders,
 *   sessions); picking inserts the plain mention text or the command name.
 *
 * The prompt list and the per-chat window frames live in the browser's local
 * storage, so they survive reloads and restarts. Nothing is sent anywhere
 * except the prompt you explicitly send.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-deferred-prompts',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef, useState } = React
    const h = React.createElement

    const NS = 'deferredPrompts'
    const STYLE_KEY = 'dsh-plugin-deferred-prompts/prompts.css'
    const STORAGE_KEY = 'dsh-plugin-deferred-prompts/state/v1'

    const MIN_WIDTH = 320
    const MIN_HEIGHT = 260
    const EDGE = 20
    const NOTICE_MS = 8000
    const SUGGEST_DEBOUNCE_MS = 90
    /** Per-source cap; commands and skills are both listed in full (the popup scrolls). */
    const SUGGEST_GROUP_LIMIT = 200
    /** Optional `dsh-plugin-skills-control` organization, served by its Host route. */
    const CONTROL_STATE_URL = 'api/skills-control/state'
    const CONTROL_TTL_MS = 4000
    const HIDDEN_PACK_ID = '~hidden'
    const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    const PACK_ID_RE = /^[a-z0-9][a-z0-9-]*$/
    const COMMAND_TTL_MS = 60000
    const LISTBOX_ID = 'dfp-suggest-list'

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
      'action.sending': 'Sending…',
      'action.edit': 'Edit',
      'action.delete': 'Delete',
      'action.save': 'Save',
      'action.cancel': 'Cancel',
      'action.add': 'Add prompt',
      'action.undo': 'Undo',
      'action.showMore': 'Show more',
      'action.showLess': 'Show less',
      'placeholder.add': 'Write a prompt to keep for later…',
      'placeholder.edit': 'Edit the prompt…',
      'editor.editing': 'Editing a saved prompt',
      'empty.title': 'No deferred prompts yet',
      'empty.hint': 'Write a prompt below to keep it for later.',
      'notice.sent': 'Prompt sent to the chat.',
      'notice.noChat': 'Open a chat to send this prompt.',
      'notice.failed': 'Could not send: {error}',
      'count': '{count} saved',
      'suggest.label': 'Suggestions',
      'suggest.loading': 'Loading…',
      'suggest.noMatches': 'No matches',
      'suggest.userOnly': 'user-only',
      'suggest.group.commands': 'Commands',
      'suggest.group.skills': 'Skills',
      'suggest.group.files': 'Files',
      'suggest.group.sessions': 'Sessions',
      'suggest.group.pinnedPacks': 'Pinned packs',
      'suggest.group.pinnedSkills': 'Pinned skills',
      'suggest.group.packs': 'Packs',
      'suggest.group.hidden': 'Hidden',
      'suggest.hiddenPack': 'Hidden',
      'suggest.packCount': '{count} skills',
      'suggest.manageSkills': 'Manage skill packs, pins, and visibility',
      'hint.ctrlEnter': 'Ctrl+Enter',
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
      'action.sending': 'Отправка…',
      'action.edit': 'Изменить',
      'action.delete': 'Удалить',
      'action.save': 'Сохранить',
      'action.cancel': 'Отмена',
      'action.add': 'Добавить',
      'action.undo': 'Вернуть',
      'action.showMore': 'Показать полностью',
      'action.showLess': 'Свернуть',
      'placeholder.add': 'Напишите промпт, который не хотите забыть…',
      'placeholder.edit': 'Измените промпт…',
      'editor.editing': 'Редактирование сохранённого промпта',
      'empty.title': 'Отложенных промптов пока нет',
      'empty.hint': 'Напишите промпт ниже, чтобы сохранить его на потом.',
      'notice.sent': 'Промпт отправлен в чат.',
      'notice.noChat': 'Откройте чат, чтобы отправить этот промпт.',
      'notice.failed': 'Не удалось отправить: {error}',
      'count': 'сохранено: {count}',
      'suggest.label': 'Подсказки',
      'suggest.loading': 'Загрузка…',
      'suggest.noMatches': 'Нет совпадений',
      'suggest.userOnly': 'только для пользователей',
      'suggest.group.commands': 'Команды',
      'suggest.group.skills': 'Скиллы',
      'suggest.group.files': 'Файлы',
      'suggest.group.sessions': 'Сессии',
      'suggest.group.pinnedPacks': 'Закреплённые паки',
      'suggest.group.pinnedSkills': 'Закреплённые скиллы',
      'suggest.group.packs': 'Паки',
      'suggest.group.hidden': 'Скрытые',
      'suggest.hiddenPack': 'Скрытые',
      'suggest.packCount': 'Скиллов: {count}',
      'suggest.manageSkills': 'Паки, закрепление и видимость скиллов',
      'hint.ctrlEnter': 'Ctrl+Enter',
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
      'action.sending': '发送中…',
      'action.edit': '编辑',
      'action.delete': '删除',
      'action.save': '保存',
      'action.cancel': '取消',
      'action.add': '添加',
      'action.undo': '撤销',
      'action.showMore': '展开',
      'action.showLess': '收起',
      'placeholder.add': '写下不想忘记的提示词…',
      'placeholder.edit': '编辑提示词…',
      'editor.editing': '正在编辑已保存的提示词',
      'empty.title': '还没有延迟提示词',
      'empty.hint': '在下方写下提示词，留待以后使用。',
      'notice.sent': '提示词已发送到对话。',
      'notice.noChat': '请先打开一个对话再发送。',
      'notice.failed': '发送失败：{error}',
      'count': '已保存：{count}',
      'suggest.label': '建议',
      'suggest.loading': '加载中…',
      'suggest.noMatches': '没有匹配项',
      'suggest.userOnly': '仅用户',
      'suggest.group.commands': '命令',
      'suggest.group.skills': '技能',
      'suggest.group.files': '文件',
      'suggest.group.sessions': '会话',
      'suggest.group.pinnedPacks': '已固定技能包',
      'suggest.group.pinnedSkills': '已固定技能',
      'suggest.group.packs': '技能包',
      'suggest.group.hidden': '已隐藏',
      'suggest.hiddenPack': '已隐藏',
      'suggest.packCount': '{count} 个技能',
      'suggest.manageSkills': '管理技能包、固定和可见性',
      'hint.ctrlEnter': 'Ctrl+Enter',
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
.dfp-count{flex:none;padding:1px 7px;border-radius:6px;background:var(--dsw-alias-interactive-bg-hover);font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}
.dfp-spacer{flex:1;min-width:8px}
.dfp-win-btn{display:inline-flex;flex:none;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dfp-win-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-win-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-body{display:flex;flex:1;flex-direction:column;min-height:0}
.dfp-notice{display:flex;flex:none;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dfp-notice[data-kind=error]{color:var(--dsw-alias-state-error-primary)}
.dfp-notice[data-kind=sent]{color:var(--dsw-alias-state-success-primary)}
.dfp-notice-text{min-width:0;overflow-wrap:anywhere}
.dfp-link{flex:none;margin-left:auto;padding:2px 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-link);font:inherit;font-size:12px;cursor:pointer}
.dfp-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dfp-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 10px}
.dfp-card{box-sizing:border-box;margin-bottom:8px;padding:10px 10px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.dfp-card:last-child{margin-bottom:0}
.dfp-card[data-editing]{border-color:var(--dsw-alias-state-business-primary)}
.dfp-text{white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}
.dfp-text[data-clamped]{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}
.dfp-more{align-self:flex-start;margin-top:4px;padding:0;border:0;background:transparent;color:var(--dsw-alias-link);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.dfp-more:hover{text-decoration:underline}
.dfp-more:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px;border-radius:3px}
.dfp-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}
.dfp-card-tools{display:flex;align-items:center;gap:4px}
.dfp-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dfp-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-icon-btn .dfp-glyph{width:15px;height:15px}
.dfp-icon-danger:hover{color:var(--dsw-alias-state-error-primary)}
.dfp-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.dfp-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dfp-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dfp-btn:disabled{opacity:.55;cursor:default}
.dfp-btn-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted)}
.dfp-btn-primary:hover{background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-inverted)}
.dfp-btn-primary:disabled:hover{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted)}
.dfp-btn-send{justify-content:center;min-width:104px}
.dfp-btn .dfp-glyph{width:14px;height:14px}
.dfp-spin{display:inline-block;width:14px;height:14px;box-sizing:border-box;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:dfp-spin .7s linear infinite}
@keyframes dfp-spin{to{transform:rotate(360deg)}}
.dfp-empty{padding:18px 12px;text-align:center;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.dfp-empty strong{display:block;margin-bottom:3px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.dfp-editor{display:flex;flex:none;flex-direction:column;gap:6px;padding:8px 10px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dfp-editing-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-state-business-primary)}
.dfp-textarea{box-sizing:border-box;width:100%;min-height:64px;max-height:180px;resize:none;overflow-y:auto;padding:8px 9px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:18px}
.dfp-textarea::placeholder{color:var(--dsw-alias-label-tertiary)}
.dfp-textarea:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-1px}
.dfp-editor-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.dfp-suggest{display:flex;flex-direction:column;max-height:180px;overflow-y:auto;overscroll-behavior:contain;padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dfp-suggest-row{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:16px;text-align:left;cursor:pointer}
.dfp-suggest-row:hover,.dfp-suggest-row[data-active]{background:var(--dsw-alias-interactive-bg-hover)}
.dfp-suggest-row .dfp-glyph{flex:none;width:14px;height:14px;color:var(--dsw-alias-menu-icon,var(--dsw-alias-label-tertiary))}
.dfp-suggest-slash{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:13px;line-height:14px;color:var(--dsw-alias-menu-icon,var(--dsw-alias-label-tertiary))}
.dfp-suggest-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dfp-suggest-detail{flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}
.dfp-suggest-empty{padding:8px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary);text-align:center}
.dfp-suggest-head{flex:none;padding:4px 8px 2px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}
.dfp-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none}
.dfp-resize::after{content:'';position:absolute;right:4px;bottom:4px;width:7px;height:7px;border-right:1.5px solid var(--dsw-alias-label-dimmed);border-bottom:1.5px solid var(--dsw-alias-label-dimmed);border-radius:0 0 2px 0}
@media (prefers-reduced-motion: reduce){.dfp-spin{animation:none}}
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

    /** Active `/` or `@` token at the caret, mirroring the composer's grammar. */
    function activeToken(text, caret) {
      const before = text.slice(0, caret)
      const slash = /^\/([^\s]*)$/u.exec(before)
      if (slash !== null) return { trigger: '/', query: slash[1], start: 0, end: caret, quoted: false }
      const quoted = /(?:^|\s)(@"([^"]*))$/u.exec(before)
      if (quoted !== null) return { trigger: '@', query: quoted[2], start: caret - quoted[1].length, end: caret, quoted: true }
      const plain = /(?:^|\s)(@([^\s]*))$/u.exec(before)
      if (plain !== null) return { trigger: '@', query: plain[2], start: caret - plain[1].length, end: caret, quoted: false }
      return null
    }

    /**
     * `skills-control` match score: exact > prefix > substring > ordered
     * subsequence > no match. Used for its pack/pin/hidden ordering.
     */
    function controlScore(text, query) {
      if (query === '') return 1
      const haystack = String(text).toLowerCase()
      const needle = String(query).toLowerCase()
      if (haystack === needle) return 100
      if (haystack.startsWith(needle)) return 50
      if (haystack.includes(needle)) return 20
      let at = 0
      for (const char of haystack) {
        if (char === needle[at]) at += 1
        if (at === needle.length) return 10
      }
      return 0
    }

    /** Normalize the skills-control state payload (its own client's rules). */
    function normalizeControlState(raw) {
      const state = { packs: [], pinnedSkills: [], hiddenSkills: [] }
      if (raw === null || raw === undefined || typeof raw !== 'object') return state
      const names = (value) => {
        const out = []
        if (!Array.isArray(value)) return out
        for (const item of value) {
          if (typeof item !== 'string' || !SKILL_NAME_RE.test(item) || out.includes(item)) continue
          out.push(item)
        }
        return out
      }
      const used = new Set()
      if (Array.isArray(raw.packs)) {
        for (const entry of raw.packs) {
          if (entry === null || typeof entry !== 'object') continue
          const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 80) : ''
          let id = typeof entry.id === 'string' && PACK_ID_RE.test(entry.id) ? entry.id : ''
          if (id === '' || used.has(id)) {
            let n = 1
            while (used.has(`pack-${n}`)) n += 1
            id = `pack-${n}`
          }
          used.add(id)
          state.packs.push({ id, name: name || id, skills: names(entry.skills), pinned: entry.pinned === true })
        }
      }
      state.pinnedSkills = names(raw.pinnedSkills)
      state.hiddenSkills = names(raw.hiddenSkills)
      return state
    }

    /**
     * Build the `/` skill rows with the skills-control organization: pinned
     * packs, pinned skills, remaining packs, loose skills, then the Hidden pack
     * (which stays last). A query searches every non-hidden skill, and
     * `/pack-id/` or `/~hidden/` scopes the list inside one pack.
     * @param {Array<{name: string, description: string, userOnly: boolean}>} skills - session catalog.
     * @param {{packs: object[], pinnedSkills: string[], hiddenSkills: string[]}} control - normalized state.
     * @param {string} query - text after `/` (may carry a pack prefix).
     * @param {string} hiddenPackLabel - localized Hidden pack title, matched by a query.
     */
    function buildControlSkillRows(skills, control, query, hiddenPackLabel) {
      const byName = new Map()
      for (const skill of skills) {
        if (!byName.has(skill.name)) byName.set(skill.name, skill)
      }
      if (byName.size === 0) return []
      const hiddenNames = new Set(control.hiddenSkills)
      const pinnedNames = new Set(control.pinnedSkills)
      const hiddenRows = control.hiddenSkills.filter(name => byName.has(name)).map(name => byName.get(name))
      const skillRow = skill => ({
        key: `k:${skill.name}`,
        kind: 'skill',
        label: `/${skill.name}`,
        detail: skill.description ?? '',
        name: skill.name,
        userOnly: skill.userOnly === true,
        sectioned: true,
      })
      const scopeSkillRow = (skill, group) => ({ ...skillRow(skill), group, sectioned: false })

      // Pack scope: `/<packId>/<filter>`; hidden scope: `~hidden/<filter>`.
      const hiddenMatch = /^~hidden\/(.*)$/.exec(query)
      if (hiddenMatch !== null) {
        const filter = hiddenMatch[1]
        let rows = hiddenRows.filter(skill => filter === '' || controlScore(skill.name, filter) > 0)
        if (filter !== '') {
          rows = [...rows].sort((left, right) => controlScore(right.name, filter) - controlScore(left.name, filter))
        }
        return rows.map(skill => scopeSkillRow(skill, 'hidden'))
      }
      const packMatch = /^([a-z0-9][a-z0-9-]*)\/(.*)$/.exec(query)
      if (packMatch !== null) {
        const pack = control.packs.find(entry => entry.id === packMatch[1])
        if (pack !== undefined) {
          const filter = packMatch[2]
          let rows = []
          for (const name of pack.skills) {
            const skill = byName.get(name)
            if (skill === undefined || hiddenNames.has(name)) continue
            if (filter !== '' && controlScore(name, filter) === 0) continue
            rows.push(skill)
          }
          if (filter !== '') {
            rows = [...rows].sort((left, right) => controlScore(right.name, filter) - controlScore(left.name, filter))
          }
          return rows.map(skill => scopeSkillRow(skill, 'skills'))
        }
      }

      const searching = query !== ''
      const visiblePacks = control.packs.filter(pack =>
        pack.skills.some(name => byName.has(name) && !hiddenNames.has(name)))
      const packOf = new Map()
      for (const pack of visiblePacks) {
        for (const name of pack.skills) {
          if (!packOf.has(name)) packOf.set(name, pack.id)
        }
      }
      const rows = []
      const packMatches = pack => !searching
        || controlScore(pack.name, query) > 0
        || controlScore(pack.id, query) > 0
      const sortPacks = list => (searching
        ? [...list].sort((left, right) =>
          Math.max(controlScore(right.name, query), controlScore(right.id, query))
          - Math.max(controlScore(left.name, query), controlScore(left.id, query)))
        : list)
      const sortSkills = list => (searching
        ? [...list].sort((left, right) => controlScore(right.name, query) - controlScore(left.name, query))
        : list)
      const packRow = (pack, group) => ({
        key: `p:${group}:${pack.id}`,
        kind: 'pack',
        group,
        label: pack.name,
        detail: '',
        mention: `/${pack.id}/`,
        count: pack.skills.filter(name => byName.has(name) && !hiddenNames.has(name)).length,
        drill: true,
        sectioned: true,
      })

      // 1. Pinned packs.
      for (const pack of sortPacks(visiblePacks.filter(pack => pack.pinned && packMatches(pack)))) {
        rows.push(packRow(pack, 'pinnedPacks'))
      }
      // 2. Pinned skills (hidden always wins over pin).
      const pinnedSkills = []
      for (const name of control.pinnedSkills) {
        const skill = byName.get(name)
        if (skill === undefined || hiddenNames.has(name)) continue
        if (searching && controlScore(name, query) === 0) continue
        pinnedSkills.push(skill)
      }
      for (const skill of sortSkills(pinnedSkills)) rows.push({ ...skillRow(skill), group: 'pinnedSkills' })
      // 3. Remaining packs.
      for (const pack of sortPacks(visiblePacks.filter(pack => !pack.pinned && packMatches(pack)))) {
        rows.push(packRow(pack, 'packs'))
      }
      // 4. Skills. An empty query lists loose skills only; a typed query
      // searches every non-hidden skill, including pack members.
      const loose = []
      for (const skill of skills) {
        if (hiddenNames.has(skill.name) || pinnedNames.has(skill.name)) continue
        if (!searching) {
          if (packOf.has(skill.name)) continue
          loose.push(skill)
        } else {
          if (controlScore(skill.name, query) === 0) continue
          loose.push(skill)
        }
      }
      for (const skill of sortSkills(loose)) rows.push({ ...skillRow(skill), group: 'skills' })
      // 5. The Hidden pack, always last; a query also lists matching hidden skills.
      if (hiddenRows.length > 0) {
        const hiddenPackMatches = !searching
          || controlScore(HIDDEN_PACK_ID, query) > 0
          || controlScore('hidden', query) > 0
          || controlScore(String(hiddenPackLabel ?? ''), query) > 0
        if (hiddenPackMatches) {
          rows.push({
            key: 'p:hidden',
            kind: 'pack',
            group: 'hidden',
            label: '',
            detail: '',
            mention: `/${HIDDEN_PACK_ID}/`,
            count: hiddenRows.length,
            drill: true,
            hiddenPack: true,
            sectioned: true,
          })
        }
        if (searching) {
          const matches = hiddenRows.filter(skill => controlScore(skill.name, query) > 0)
          for (const skill of sortSkills(matches)) rows.push({ ...skillRow(skill), group: 'hidden' })
        }
      }
      return rows
    }

    /** Fuzzy rank of the composer's `/` menu: subsequence hits, prefixes first. */
    function rankByName(items, query) {
      const q = String(query ?? '').toLowerCase()
      if (q === '') return items
      const scored = []
      for (const item of items) {
        const name = String(item.name).toLowerCase()
        let gaps = 0
        let at = -1
        let matched = 0
        for (let i = 0; i < name.length && matched < q.length; i++) {
          if (name[i] === q[matched]) {
            if (at >= 0) gaps += i - at - 1
            at = i
            matched += 1
          }
        }
        if (matched < q.length) continue
        scored.push({ item, prefix: name.startsWith(q) ? 0 : 1, gaps })
      }
      scored.sort((a, b) => (a.prefix - b.prefix) || (a.gaps - b.gaps))
      return scored.map(entry => entry.item)
    }

    /** Same text the composer's clipboard projection puts into a sent prompt. */
    function fileMentionFor(candidate, preserveQuote) {
      const raw = typeof candidate?.path === 'string' ? candidate.path : ''
      if (raw === '') return undefined
      const path = candidate.kind === 'directory' ? `${raw.replace(/\/+$/u, '')}/` : raw
      if (/[\u0000-\u001f\u007f-\u009f"]/u.test(path)) return undefined
      const quoted = preserveQuote === true || /\s/u.test(path)
      if (!quoted) return `@${path}`
      if (candidate.kind === 'directory') return `@"${path}`
      return `@"${path}"`
    }

    // ------------------------------------------------------------- storage

    /** Oldest prompt first; equal creation times keep their stored order. */
    function sortPrompts(list) {
      return [...list].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
    }

    /** Read the saved prompts and per-chat window frames; anything malformed is dropped. */
    function loadState() {
      const fallback = { prompts: [], windows: {} }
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
        const windows = {}
        const rawWindows = parsed?.windows
        if (rawWindows !== null && typeof rawWindows === 'object') {
          for (const key of Object.keys(rawWindows)) {
            const frame = rawWindows[key]
            if (frame === null || typeof frame !== 'object') continue
            const width = Number.isFinite(frame.width) && frame.width > 0 ? frame.width : 0
            const height = Number.isFinite(frame.height) && frame.height > 0 ? frame.height : 0
            windows[key] = {
              // A restored "open" without a real frame would mount a zero-size box.
              open: frame.open === true && width > 0 && height > 0,
              x: Number.isFinite(frame.x) ? frame.x : 0,
              y: Number.isFinite(frame.y) ? frame.y : 0,
              width,
              height,
              maximized: frame.maximized === true,
            }
          }
        }
        return { prompts: sortPrompts(prompts), windows }
      } catch (_unavailable) {
        return fallback
      }
    }

    function saveState(state) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          prompts: state.prompts.map(prompt => ({ id: prompt.id, text: prompt.text, createdAt: prompt.createdAt })),
          windows: state.windows,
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
     * @param {any} ctx - client root context (sessions and remote gateway).
     * @param {{getSnapshot: () => any, set: (next: any) => void}} store - state store.
     */
    function createApi(ctx, store) {
      const read = () => store.getSnapshot()
      const frameOf = (state, chatId) => (chatId === undefined || chatId === null ? undefined : state.windows[chatId])
      const setWindow = (chatId, patch) => {
        if (chatId === undefined || chatId === null) return
        const state = read()
        const current = frameOf(state, chatId) ?? emptyFrame()
        store.set({ ...state, windows: { ...state.windows, [chatId]: { ...current, ...patch } } })
      }
      const commandCache = new Map()
      const skillCache = new Map()
      let controlCache = null
      let controlFetchedAt = 0
      let controlPending = null
      /**
       * Organization state of the optional `dsh-plugin-skills-control` plugin,
       * read from its Host route (`api/skills-control/state`). `null` when the
       * plugin is absent or the route fails: the picker then stays the plain
       * flat skill list.
       */
      const controlState = async () => {
        if (typeof fetch !== 'function') return null
        if (controlCache !== null && controlFetchedAt > 0 && Date.now() - controlFetchedAt < CONTROL_TTL_MS) return controlCache
        if (controlPending !== null) return controlPending
        controlPending = (async () => {
          try {
            const response = await fetch(CONTROL_STATE_URL, { cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const data = await response.json()
            controlCache = normalizeControlState(data)
            controlFetchedAt = Date.now()
          } catch (_unavailable) {
            controlCache = null
            controlFetchedAt = 0
          } finally {
            controlPending = null
          }
          return controlCache
        })()
        return controlPending
      }

      const open = (chatId) => {
        if (chatId === undefined || chatId === null) return
        const state = read()
        const current = frameOf(state, chatId)
        const geometry = current !== undefined && current.width > 0 && current.height > 0 ? {} : defaultFrame()
        store.set({
          ...state,
          windows: { ...state.windows, [chatId]: { ...(current ?? emptyFrame()), ...geometry, open: true } },
        })
      }

      const close = (chatId) => {
        const state = read()
        const current = frameOf(state, chatId)
        if (current === undefined || current.open !== true) return
        store.set({ ...state, windows: { ...state.windows, [chatId]: { ...current, open: false } } })
      }

      const toggle = (chatId) => {
        if (frameOf(read(), chatId)?.open === true) close(chatId)
        else open(chatId)
      }

      const addPrompt = (text) => {
        const prompt = { id: newPromptId(), text, createdAt: Date.now() }
        const state = read()
        // Chronological queue: new prompts join at the bottom.
        store.set({ ...state, prompts: [...state.prompts, prompt] })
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
        store.set({ ...state, prompts: sortPrompts([...state.prompts, prompt]) })
      }

      /**
       * One generated Remote namespace. The gateway mounts each namespace as
       * its own service `remote.<name>`; the bare `remote` service has no such
       * property, so look the namespace up by its service name (and keep the
       * proxy access as a fallback).
       */
      const faceOf = (name) => {
        const readers = [
          () => ctx.get?.(`remote.${name}`),
          () => ctx.get?.('remote')?.[name],
          () => ctx.remote?.[name],
        ]
        for (const read of readers) {
          try {
            const value = read()
            if (value !== undefined && value !== null) return value
          } catch (_unavailable) {
            // try the next binding
          }
        }
        return undefined
      }

      const call = (fn) => {
        try {
          const value = fn()
          if (value !== null && typeof value === 'object' && typeof value.then === 'function') {
            return value.catch(() => null)
          }
          return Promise.resolve(value === undefined ? null : value)
        } catch (_unavailable) {
          return Promise.resolve(null)
        }
      }

      const isSubagent = (sessionId) => {
        try {
          return ctx.sessions.subagentAddress(sessionId) !== undefined
        } catch (_unavailable) {
          return false
        }
      }

      const commandsOf = async (commands, sessionId) => {
        if (isSubagent(sessionId)) return []
        const cached = commandCache.get(String(sessionId))
        if (cached !== undefined && Date.now() - cached.at < COMMAND_TTL_MS) return cached.list
        const result = await call(() => commands.list?.(sessionId))
        if (result === null || result.ok !== true) return []
        const list = Array.isArray(result.value) ? result.value : []
        commandCache.set(String(sessionId), { list, at: Date.now() })
        return list
      }

      const skillsOf = async (skills, sessionId, signal) => {
        if (isSubagent(sessionId)) return []
        const cached = skillCache.get(String(sessionId))
        if (cached !== undefined && Date.now() - cached.at < COMMAND_TTL_MS) return cached.list
        const result = await call(() => skills.list?.({ sessionId }, signal))
        if (result === null || result.ok !== true) return []
        // `skills/list` answers `{ skills: SkillEntry[] }`; accept a bare array too.
        const value = result.value
        const list = Array.isArray(value)
          ? value
          : (value !== null && typeof value === 'object' && Array.isArray(value.skills) ? value.skills : [])
        skillCache.set(String(sessionId), { list, at: Date.now() })
        return list
      }

      /**
       * Candidates for one `/` or `@` token, from the same Host sources the
       * composer's suggestion menu reads: the slash menu merges the command
       * catalog with the skill catalog (`skills/list`), and `@` reads the
       * file/folder and session reference lists.
       * @param {string | undefined} sessionId - viewed chat.
       * @param {{trigger: string, query: string, quoted?: boolean}} token - active token.
       * @param {AbortSignal | undefined} signal - cancellation of a superseded request.
       * @returns {Promise<Array<{key: string, kind: string, label: string, detail: string, mention?: string, name?: string, userOnly?: boolean}>>}
       */
      const suggest = async (sessionId, token, signal) => {
        if (sessionId === undefined || sessionId === null) return []
        if (token.trigger === '/') {
          const commands = faceOf('commands')
          const skills = faceOf('skills')
          if (commands === undefined && skills === undefined) return []
          const [commandList, skillList, control] = await Promise.all([
            commands === undefined ? Promise.resolve([]) : commandsOf(commands, sessionId),
            skills === undefined ? Promise.resolve([]) : skillsOf(skills, sessionId, signal),
            controlState(),
          ])
          if (signal?.aborted === true) return []
          const query = String(token.query ?? '')
          const commandItems = commandList.filter(item => item !== null && typeof item === 'object' && typeof item.name === 'string')
          // skills-control contributes a client-side `/skills` command (the
          // manager dialog); it is not in the Host catalog, so add it while its
          // plugin is present.
          const hasSkillsCommand = commandItems.some(item => item.name === 'skills')
          const manageSkillsRow = control !== null && !hasSkillsCommand
          const rankable = manageSkillsRow
            ? [...commandItems, { name: 'skills', description: '' }]
            : commandItems
          const commandRows = rankByName(rankable, query).map(item => ({
            key: `c:${item.name}`,
            kind: 'command',
            group: 'commands',
            label: `/${item.name}`,
            detail: typeof item.description === 'string' ? item.description : '',
            name: item.name,
            ...(manageSkillsRow && item.name === 'skills' ? { manageSkills: true } : {}),
          }))
          // A skill that shares a name with a host command resolves to the
          // command in the composer, so the menu keeps only the command row.
          const commandNames = new Set(commandRows.map(row => row.name))
          const baseSkills = skillList
            .filter(item => item !== null && typeof item === 'object' && typeof item.name === 'string' && !commandNames.has(item.name))
            .map(item => ({
              name: item.name,
              description: typeof item.description === 'string' ? item.description : '',
              userOnly: item.modelInvocable === false,
            }))
          const skillRows = control === null
            ? rankByName(baseSkills, query).map(item => ({
              key: `k:${item.name}`,
              kind: 'skill',
              group: 'skills',
              label: `/${item.name}`,
              detail: item.description,
              name: item.name,
              userOnly: item.userOnly === true,
            }))
            : buildControlSkillRows(baseSkills, control, query, String(token.hiddenPackLabel ?? ''))
          // Every command and every skill is listed: the popup scrolls, so a
          // small global cap would silently hide half of the composer's menu.
          return [
            ...commandRows.slice(0, SUGGEST_GROUP_LIMIT),
            ...skillRows.slice(0, SUGGEST_GROUP_LIMIT),
          ]
        }
        const quoted = token.quoted === true
        const filesFace = faceOf('fileReferences')
        const filesPromise = filesFace === undefined
          ? Promise.resolve(null)
          : call(() => filesFace.list?.(sessionId, token.query, signal))
        const sessionsFace = quoted ? undefined : faceOf('sessionReferenceResolver')
        const sessionsPromise = sessionsFace === undefined
          ? Promise.resolve(null)
          : call(() => sessionsFace.candidates?.(sessionId, token.query, signal))
        const [filesResult, sessionsResult] = await Promise.all([filesPromise, sessionsPromise])
        if (signal?.aborted === true) return []
        const rows = []
        let fileRows = 0
        const fileValue = filesResult !== null && filesResult.ok === true && Array.isArray(filesResult.value)
          ? filesResult.value
          : []
        for (const candidate of fileValue) {
          if (candidate === null || typeof candidate !== 'object') continue
          const mention = fileMentionFor(candidate, quoted)
          if (mention === undefined) continue
          const directory = candidate.kind === 'directory'
          const path = String(candidate.path)
          const slash = path.lastIndexOf('/')
          rows.push({
            key: `f:${candidate.kind}:${path}`,
            kind: directory ? 'directory' : 'file',
            group: 'files',
            label: `${path.slice(slash + 1)}${directory ? '/' : ''}`,
            detail: slash < 0 ? '' : path.slice(0, slash),
            mention,
          })
          fileRows += 1
          if (fileRows >= SUGGEST_GROUP_LIMIT) break
        }
        const sessionValue = sessionsResult !== null && sessionsResult.ok === true && Array.isArray(sessionsResult.value)
          ? sessionsResult.value
          : []
        let sessionRows = 0
        for (const candidate of sessionValue) {
          if (candidate === null || typeof candidate !== 'object') continue
          if (typeof candidate.mention !== 'string' || candidate.mention === '') continue
          const label = typeof candidate.displayTitle === 'string' && candidate.displayTitle !== ''
            ? candidate.displayTitle
            : (typeof candidate.label === 'string' && candidate.label !== '' ? candidate.label : String(candidate.sessionId))
          rows.push({
            key: `s:${candidate.sessionId}`,
            kind: 'session',
            group: 'sessions',
            label,
            detail: candidate.sameWorkspace === true || typeof candidate.cwd !== 'string' ? '' : candidate.cwd,
            mention: candidate.mention,
          })
          sessionRows += 1
          if (sessionRows >= SUGGEST_GROUP_LIMIT) break
        }
        return rows
      }

      /** Route a `/` command line through the composer's own submit. */
      const sendCommand = (sessionId, line) => {
        let input
        try {
          const actx = ctx.sessions.binding(sessionId)?.ctx
          const conversation = actx?.get?.('conversation')
          input = conversation?.input?.for?.(actx)
        } catch (_unavailable) {
          input = undefined
        }
        if (input === undefined || input === null) return null
        let previous = ''
        try { previous = String(input.state.getSnapshot().draft ?? '') } catch (_unavailable) { previous = '' }
        try {
          input.setDraft(line)
          input.submit('queue', 'click')
        } catch (error) {
          return { ok: false, code: 'failed', error: String(error?.message ?? error) }
        }
        if (previous !== '') restoreDraftLater(input, previous)
        return { ok: true }
      }

      const restoreDraftLater = (input, previous) => {
        const started = Date.now()
        const tick = () => {
          let state
          try { state = input.state.getSnapshot() } catch (_unavailable) { return }
          if (state.phase === 'plain') {
            // Only put the draft back when the command finished on an empty input;
            // a pending claim or popup owns the composer now.
            try { if (state.draft === '') input.setDraft(previous) } catch (_unavailable) {}
            return
          }
          if (Date.now() - started < 2000) setTimeout(tick, 100)
        }
        setTimeout(tick, 100)
      }

      /**
       * Send one prompt into a Session. Plain text goes through the same path
       * the composer uses (local echo, then the Session's prompt with its
       * request id). A line starting with `/` on a non-subagent chat is handed
       * to the composer's submit so its command adjudication runs.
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

        const line = text.trim()
        if (line.startsWith('/') && !isSubagent(sessionId)) {
          const viaComposer = sendCommand(sessionId, line)
          if (viaComposer !== null) return viaComposer
        }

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

      return { open, close, toggle, addPrompt, updatePrompt, removePrompt, restorePrompt, sendPrompt, suggest, setWindow }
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

    function IconFile() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M4.2 2.2h5l2.6 2.6v9H4.2z' }),
        h('path', { d: 'M9.2 2.2v2.8h2.6' }),
      )
    }

    function IconFolder() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M2.4 4.2h4l1.2 1.4h6v7.2H2.4z' }),
      )
    }

    function IconChat() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M2.6 3.4h10.8v7.2H7.8L4.8 13.2v-2.6H2.6z' }),
      )
    }

    function IconSkill() {
      return h('svg', {
        className: 'dfp-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M8.4 1.9 4 8.2h3l-.6 5.9 4.6-6.4h-3z' }),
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

    function SuggestionGlyph({ kind }) {
      if (kind === 'command') return h('span', { className: 'dfp-suggest-slash', 'aria-hidden': true }, '/')
      if (kind === 'skill') return h(IconSkill)
      if (kind === 'pack') return h(IconFolder)
      if (kind === 'directory') return h(IconFolder)
      if (kind === 'session') return h(IconChat)
      return h(IconFile)
    }

    // -------------------------------------------------------------- the cards

    /** One saved prompt: text (long ones clamp behind a disclosure) plus actions. */
    function PromptCard(props) {
      const { prompt, editing, sending, t, onEdit, onDelete, onSend } = props
      const [expanded, setExpanded] = useState(false)
      const long = prompt.text.length > 420 || prompt.text.split('\n').length > 8
      return h('article', {
        className: 'dfp-card',
        'data-editing': editing ? '' : undefined,
      },
        h('div', { className: 'dfp-text', 'data-clamped': long && !expanded ? '' : undefined }, prompt.text),
        long
          ? h('button', {
            type: 'button',
            className: 'dfp-more',
            onClick: () => { setExpanded(value => !value) },
          }, expanded ? t('action.showLess') : t('action.showMore'))
          : null,
        h('div', { className: 'dfp-card-foot' },
          h('div', { className: 'dfp-card-tools' },
            h('button', {
              type: 'button',
              className: 'dfp-icon-btn',
              title: t('action.edit'),
              'aria-label': t('action.edit'),
              onClick: onEdit,
            }, h(IconPencil)),
            h('button', {
              type: 'button',
              className: 'dfp-icon-btn dfp-icon-danger',
              title: t('action.delete'),
              'aria-label': t('action.delete'),
              onClick: onDelete,
            }, h(IconTrash))),
          h('button', {
            type: 'button',
            className: 'dfp-btn dfp-btn-primary dfp-btn-send',
            title: t('action.send'),
            'aria-busy': sending ? true : undefined,
            disabled: sending,
            onClick: onSend,
          },
            sending ? h('span', { className: 'dfp-spin', 'aria-hidden': true }) : h(IconSend),
            sending ? t('action.sending') : t('action.send'))))
    }

    // -------------------------------------------------------------- the body

    /**
     * Prompt list, editor with `/` and `@` suggestions, and the send logic.
     */
    function PromptsBody(props) {
      const { prompts, chatId, api, t } = props
      const [draft, setDraft] = useState('')
      const [editingId, setEditingId] = useState(null)
      const [sendingId, setSendingId] = useState(null)
      const [notice, setNotice] = useState(null)
      const [suggestion, setSuggestion] = useState(null)
      const editorRef = useRef(null)
      const timerRef = useRef(undefined)
      const abortRef = useRef(undefined)
      const seqRef = useRef(0)

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => { setNotice(null) }, NOTICE_MS)
        return () => { clearTimeout(timer) }
      }, [notice])

      useEffect(() => () => {
        if (timerRef.current !== undefined) clearTimeout(timerRef.current)
        abortRef.current?.abort?.()
      }, [])

      // The textarea grows with its content: the window corner is the only resize handle.
      useEffect(() => {
        const element = editorRef.current
        if (element === null) return
        element.style.height = 'auto'
        element.style.height = `${Math.min(element.scrollHeight, 180)}px`
      }, [draft])

      // Another chat means other commands and references.
      useEffect(() => {
        if (timerRef.current !== undefined) { clearTimeout(timerRef.current); timerRef.current = undefined }
        seqRef.current += 1
        abortRef.current?.abort?.()
        abortRef.current = undefined
        setSuggestion(null)
      }, [chatId])

      const closeSuggestion = () => {
        if (timerRef.current !== undefined) { clearTimeout(timerRef.current); timerRef.current = undefined }
        seqRef.current += 1
        abortRef.current?.abort?.()
        abortRef.current = undefined
        setSuggestion(null)
      }

      const requestSuggestions = (token) => {
        if (timerRef.current !== undefined) clearTimeout(timerRef.current)
        const seq = ++seqRef.current
        setSuggestion({ ...token, rows: [], index: 0, loading: true })
        timerRef.current = setTimeout(async () => {
          timerRef.current = undefined
          abortRef.current?.abort?.()
          const controller = typeof AbortController === 'function' ? new AbortController() : undefined
          abortRef.current = controller
          let rows = []
          try {
            rows = await api.suggest(chatId, {
              trigger: token.trigger,
              query: token.query,
              quoted: token.quoted === true,
              hiddenPackLabel: t('suggest.hiddenPack'),
            }, controller?.signal)
          } catch (_unavailable) {
            rows = []
          }
          if (seq !== seqRef.current) return
          setSuggestion(current => (current === null ? current : { ...current, rows, index: 0, loading: false }))
        }, SUGGEST_DEBOUNCE_MS)
      }

      const refreshFrom = (value, caret) => {
        const token = activeToken(value, caret)
        if (token === null || chatId === undefined) {
          closeSuggestion()
          return
        }
        requestSuggestions(token)
      }

      const onDraftChange = (event) => {
        const value = event.target.value
        setDraft(value)
        refreshFrom(value, event.target.selectionStart ?? value.length)
      }

      const onDraftSelect = (event) => {
        if (typeof document !== 'undefined' && document.activeElement !== event.target) return
        refreshFrom(event.target.value, event.target.selectionStart ?? event.target.value.length)
      }

      const moveSuggestion = (delta) => {
        setSuggestion((current) => {
          if (current === null || current.rows.length === 0) return current
          const count = current.rows.length
          return { ...current, index: (current.index + delta + count) % count }
        })
      }

      const pickSuggestion = (row) => {
        const current = suggestion
        if (current === null || row === undefined) return
        const value = draft
        const before = value.slice(0, current.start)
        const after = value.slice(current.end)
        let insert
        if (row.kind === 'command') insert = `/${row.name} `
        else if (row.kind === 'directory' || row.kind === 'pack') insert = row.mention
        else insert = `${row.mention} `
        const next = before + insert + after
        const caret = before.length + insert.length
        setDraft(next)
        if (row.kind === 'directory' || row.kind === 'pack') refreshFrom(next, caret)
        else closeSuggestion()
        const place = () => {
          const element = editorRef.current
          if (element === null) return
          element.focus()
          element.setSelectionRange(caret, caret)
          element.scrollTop = element.scrollHeight
        }
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place)
        else setTimeout(place, 0)
      }

      const startEdit = (prompt) => {
        closeSuggestion()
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
        closeSuggestion()
        setEditingId(null)
        setDraft('')
      }

      const saveDraft = () => {
        const text = draft.trim()
        if (text === '') return
        closeSuggestion()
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
          return
        }
        if (suggestion !== null) {
          if (event.key === 'ArrowDown') { event.preventDefault(); moveSuggestion(1); return }
          if (event.key === 'ArrowUp') { event.preventDefault(); moveSuggestion(-1); return }
          if ((event.key === 'Enter' || event.key === 'Tab') && suggestion.rows.length > 0) {
            event.preventDefault()
            pickSuggestion(suggestion.rows[Math.min(suggestion.index, suggestion.rows.length - 1)])
            return
          }
          if (event.key === 'Escape') { event.preventDefault(); closeSuggestion(); return }
        }
        if (event.key === 'Escape' && editingId !== null) {
          event.preventDefault()
          cancelEdit()
        }
      }

      const suggestionOpen = suggestion !== null
      const activeRow = suggestionOpen ? suggestion.rows[suggestion.index] : undefined
      const rowLabel = (row) => (row.hiddenPack === true ? t('suggest.hiddenPack') : row.label)
      const rowDetail = (row) => {
        if (row.manageSkills === true) return t('suggest.manageSkills')
        if (row.kind === 'pack') return t('suggest.packCount', { count: row.count ?? 0 })
        if (row.userOnly !== true) return row.detail
        return row.detail === '' ? t('suggest.userOnly') : `${t('suggest.userOnly')} · ${row.detail}`
      }
      const groupLabels = {
        commands: t('suggest.group.commands'),
        skills: t('suggest.group.skills'),
        pinnedPacks: t('suggest.group.pinnedPacks'),
        pinnedSkills: t('suggest.group.pinnedSkills'),
        packs: t('suggest.group.packs'),
        hidden: t('suggest.group.hidden'),
        files: t('suggest.group.files'),
        sessions: t('suggest.group.sessions'),
      }
      // An empty query opens the whole menu, where the composer shows section
      // headings; a typed query drops them, except for rows that carry an
      // explicit section (skills-control's pinned/pack/hidden groups).
      const suggestionItems = []
      if (suggestionOpen) {
        let lastGroup
        suggestion.rows.forEach((row, index) => {
          if (row.group !== undefined && row.group !== lastGroup) {
            if (suggestion.query === '' || row.sectioned === true) {
              suggestionItems.push(h('div', {
                key: `g:${row.group}`,
                className: 'dfp-suggest-head',
                role: 'presentation',
              }, groupLabels[row.group] ?? row.group))
            }
          }
          if (row.group !== undefined) lastGroup = row.group
          suggestionItems.push(h('button', {
            key: row.key,
            type: 'button',
            role: 'option',
            id: `dfp-suggest-option-${index}`,
            'aria-selected': index === suggestion.index,
            className: 'dfp-suggest-row',
            'data-active': index === suggestion.index ? '' : undefined,
            onMouseDown: (event) => { event.preventDefault(); pickSuggestion(row) },
            onMouseEnter: () => {
              setSuggestion(current => (current !== null && current.index !== index ? { ...current, index } : current))
            },
          },
            h(SuggestionGlyph, { kind: row.kind }),
            h('span', { className: 'dfp-suggest-label' }, rowLabel(row)),
            rowDetail(row) === ''
              ? null
              : h('span', { className: 'dfp-suggest-detail', title: rowDetail(row) }, rowDetail(row))))
        })
      }

      return h('div', { className: 'dfp-body' },
        notice === null
          ? null
          : h('div', { className: 'dfp-notice', 'data-kind': notice.kind, role: 'status' },
            h('span', { className: 'dfp-notice-text' }, notice.text),
            notice.undo === undefined
              ? null
              : h('button', { type: 'button', className: 'dfp-link', onClick: undo }, t('action.undo'))),
        h('div', { className: 'dfp-list' },
          prompts.length === 0
            ? h('div', { className: 'dfp-empty' },
              h('strong', null, t('empty.title')),
              t('empty.hint'))
            : prompts.map(prompt => h(PromptCard, {
              key: prompt.id,
              prompt,
              editing: editingId === prompt.id,
              sending: sendingId === prompt.id,
              t,
              onEdit: () => { startEdit(prompt) },
              onDelete: () => { api.removePrompt(prompt.id); if (editingId === prompt.id) cancelEdit() },
              onSend: () => { void send(prompt) },
            }))),
        h('div', { className: 'dfp-editor' },
          suggestionOpen
            ? h('div', {
              className: 'dfp-suggest',
              role: 'listbox',
              id: LISTBOX_ID,
              'aria-label': t('suggest.label'),
            },
              suggestion.rows.length === 0
                ? h('div', { className: 'dfp-suggest-empty' },
                  suggestion.loading === true ? t('suggest.loading') : t('suggest.noMatches'))
                : suggestionItems)
            : null,
          editingId === null ? null : h('div', { className: 'dfp-editing-hint' }, t('editor.editing')),
          h('textarea', {
            ref: editorRef,
            className: 'dfp-textarea',
            value: draft,
            rows: 3,
            placeholder: editingId === null ? t('placeholder.add') : t('placeholder.edit'),
            'aria-label': editingId === null ? t('placeholder.add') : t('placeholder.edit'),
            role: 'combobox',
            'aria-autocomplete': 'list',
            'aria-haspopup': 'listbox',
            'aria-expanded': suggestionOpen,
            'aria-controls': suggestionOpen ? LISTBOX_ID : undefined,
            'aria-activedescendant': activeRow === undefined ? undefined : `dfp-suggest-option-${suggestion.index}`,
            onChange: onDraftChange,
            onSelect: onDraftSelect,
            onKeyDown: onEditorKeyDown,
            onBlur: () => { closeSuggestion() },
          }),
          h('div', { className: 'dfp-editor-foot' },
            editingId === null
              ? null
              : h('button', { type: 'button', className: 'dfp-btn', onClick: cancelEdit }, t('action.cancel')),
            h('button', {
              type: 'button',
              className: 'dfp-btn dfp-btn-primary',
              title: t('hint.ctrlEnter'),
              disabled: draft.trim() === '',
              onClick: saveDraft,
            }, editingId === null ? t('action.add') : t('action.save')))))
    }

    // -------------------------------------------------------------- the frame

    /** The floating frame: drag, resize, maximize, close; body below. */
    function PromptsWindow(props) {
      const { frame, prompts, chatId, api, t } = props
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
        api.setWindow(chatId, { x: box.current.x, y: box.current.y, width: box.current.w, height: box.current.h })
      }

      const toggleMaximize = () => {
        api.setWindow(chatId, { maximized: !maximized })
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
            : h('span', { className: 'dfp-count' }, t('count', { count: prompts.length })),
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
            onClick: () => { api.close(chatId) },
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

    /** Overlay entry: the current chat's own window while it is open there. */
    function PromptsLayer(props) {
      const { api, t, usePrompts, useSessions } = props
      const state = usePrompts(value => value)
      const chatId = useSessions(value => currentChatId(value.byId))
      const frame = chatId === undefined ? undefined : state.windows[chatId]
      if (frame === undefined || frame.open !== true) return null
      return h('div', { className: 'dfp-layer', style: { pointerEvents: 'none' } },
        h(PromptsWindow, { key: chatId, frame, prompts: state.prompts, chatId, api, t }))
    }

    /** Header trigger: opens or closes the current chat's own window. */
    function PromptsAction(props) {
      const { t, api, usePrompts, sessionId } = props
      const open = usePrompts(value => value.windows[sessionId]?.open === true)
      const count = usePrompts(value => value.prompts.length)
      return h('button', {
        type: 'button',
        className: 'dfp-trigger',
        'data-open': open ? '' : undefined,
        'aria-pressed': open,
        'aria-label': t('trigger.aria'),
        title: t('trigger.hint'),
        onClick: () => { api.toggle(sessionId) },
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
