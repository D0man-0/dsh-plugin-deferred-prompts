/**
 * Browser-half smoke test for the deferred-prompts plugin.
 *
 * Loads `client.js` in a VM sandbox with a fake module loader, React, Client
 * context, Session service, and the remote namespaces used for suggestions,
 * then exercises registrations, the prompt list, window state, persistence,
 * the `/` and `@` suggestion queries, and the send paths.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')
const plain = value => JSON.parse(JSON.stringify(value))

const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Component: class Component {
    constructor(props) {
      this.props = props
      this.state = {}
    }
  },
  Fragment: Symbol('Fragment'),
  memo: component => component,
  useCallback: fn => fn,
  useEffect: () => {},
  useMemo: fn => fn(),
  useRef: value => ({ current: value }),
  useState: value => [typeof value === 'function' ? value() : value, () => {}],
}

const styleTags = []
const document = {
  querySelector: () => null,
  createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
  head: { appendChild: tag => { styleTags.push(tag) } },
  body: {},
  activeElement: null,
  addEventListener: () => {},
  removeEventListener: () => {},
}

let definition
const storage = new Map()
const sandbox = {
  console,
  document,
  window: {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener: () => {},
    removeEventListener: () => {},
    localStorage: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => { storage.set(key, String(value)) },
      removeItem: key => { storage.delete(key) },
    },
    __ModuleLoader__: { load: value => { definition = value } },
  },
  queueMicrotask,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  AbortController,
}
sandbox.globalThis = sandbox
vm.runInNewContext(source, sandbox, { filename: 'client.js' })

assert.equal(definition?.id, 'dsh-plugin-deferred-prompts', 'module id')
const plugin = definition.factory(id => {
  if (id === 'react') return React
  if (id === 'react-dom') return { createPortal: (node, container) => ({ portal: node, container }) }
  throw new Error(`unexpected require: ${id}`)
})
assert.deepEqual([...plugin.inject], ['slots', 'locale', 'sessions'], 'required services')

// ------------------------------------------------------------------- fakes

const sendLog = []
let promptResult = { ok: true }
let promptThrows = false

const fakeSession = {
  beginSubmission(input) {
    sendLog.push({ kind: 'begin', input })
    return {
      requestId: 'req-1',
      abandon() { sendLog.push({ kind: 'abandon' }) },
    }
  },
  async prompt(content, mode, signal, requestId) {
    sendLog.push({ kind: 'prompt', content, mode, requestId })
    if (promptThrows) throw new Error('network down')
    return promptResult
  },
}

const commandListCalls = []
let remoteEnabled = true
const remote = {
  commands: {
    list: async (sessionId) => {
      commandListCalls.push(String(sessionId))
      return {
        ok: true,
        value: [
          { name: 'compact', description: 'Compact the conversation' },
          { name: 'model', description: 'Choose model' },
          { name: 'permission', description: 'Permissions' },
        ],
      }
    },
  },
  fileReferences: {
    list: async () => ({
      ok: true,
      value: [
        { path: 'README.md', kind: 'file' },
        { path: 'src', kind: 'directory' },
        { path: 'my file.txt', kind: 'file' },
        { path: 'bad"name.txt', kind: 'file' },
      ],
    }),
  },
  sessionReferenceResolver: {
    candidates: async () => ({
      ok: true,
      value: [
        {
          sessionId: 's-1',
          label: 'Session label',
          displayTitle: 'Session title',
          mention: '@[Session title](dsh-session:s-1)',
          sameWorkspace: true,
          createdAt: 1,
        },
        {
          sessionId: 's-2',
          label: 'Other',
          mention: '@[Other](dsh-session:s-2)',
          cwd: 'D:/work',
          sameWorkspace: false,
          createdAt: 2,
        },
      ],
    }),
  },
}

const inputLog = []
const fakeInput = {
  state: {
    getSnapshot: () => ({ draft: '', phase: 'plain' }),
  },
  setDraft(text) { inputLog.push({ kind: 'draft', text }) },
  submit(mode, source) { inputLog.push({ kind: 'submit', mode, source }) },
}
const fakeConversation = { input: { for: () => fakeInput } }

const registrations = []
const effects = []
let dictionaries

const subagentChat = { parentSessionId: 'chat-1', childSessionId: 'sub-chat', mode: 'continuable' }
const bindings = {
  'chat-1': {
    session: fakeSession,
    ctx: { get: name => (name === 'conversation' ? fakeConversation : undefined) },
  },
  'sub-chat': {
    session: fakeSession,
    ctx: { get: () => undefined },
  },
}

const ctx = {
  effect(fn, label) {
    effects.push({ label, dispose: fn() })
    return () => {}
  },
  locale: {
    register(namespace, value) {
      dictionaries = { namespace, dictionaries: value }
      return () => {}
    },
    bind: () => key => key,
  },
  slots: {
    inject(name, callback) {
      callback()
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  get: name => (name === 'remote' && remoteEnabled ? remote : undefined),
  sessions: {
    binding: id => bindings[id],
    subagentAddress: id => (id === 'sub-chat' ? subagentChat : undefined),
  },
}

plugin.apply(ctx)

// ------------------------------------------------------------ registrations

const byId = name => registrations.filter(entry => entry.options.name === name)
const header = byId('conversation.session.header.actions')
const overlay = byId('shell.overlay')
assert.equal(header.length, 1, 'one header trigger')
assert.equal(header[0].options.id, 'deferred-prompts')
assert.equal(header[0].options.order, 16)
assert.equal(overlay.length, 1, 'one window layer')
assert.equal(overlay[0].options.id, 'deferred-prompts')
assert.equal(overlay[0].options.order, 42)
assert.ok(styleTags.length === 1, 'stylesheet mounted once')
assert.ok(effects.some(entry => entry.label.includes('styles')), 'stylesheet effect owned')
assert.ok(effects.some(entry => entry.label.includes('dictionaries')), 'dictionary effect owned')

// -------------------------------------------------------------- dictionaries

assert.equal(dictionaries?.namespace, 'deferredPrompts')
const locales = dictionaries.dictionaries
assert.deepEqual(Object.keys(locales).sort(), ['en', 'ru', 'zh'], 'en, ru, zh dictionaries')
const enKeys = Object.keys(locales.en).sort()
for (const locale of ['ru', 'zh']) {
  assert.deepEqual(Object.keys(locales[locale]).sort(), enKeys, `${locale} keys match en`)
}
const used = new Set([...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1]))
for (const key of enKeys) {
  assert.ok(used.has(key), `key is used: ${key}`)
  assert.ok(locales.en[key].length > 0, `en value is non-empty: ${key}`)
  assert.equal(typeof locales.ru[key], 'string', `ru value is text: ${key}`)
  assert.equal(typeof locales.zh[key], 'string', `zh value is text: ${key}`)
}

// ---------------------------------------------------------------- operations

const face = header[0].options.inject()
const store = face.hooks.prompts
const api = face.api
assert.equal(typeof store.getSnapshot, 'function')
assert.equal(typeof store.subscribe, 'function')

let notifications = 0
store.subscribe(() => { notifications += 1 })

assert.equal(store.getSnapshot().window.open, false, 'window starts closed')
assert.equal(store.getSnapshot().prompts.length, 0, 'no prompts at start')

api.toggle()
assert.equal(store.getSnapshot().window.open, true, 'trigger opens the window')
assert.equal(notifications, 1, 'store notified')
const opened = store.getSnapshot().window
assert.ok(opened.width > 0 && opened.height > 0, 'window has a size')
assert.ok(opened.x >= 0 && opened.x + opened.width <= 1440, 'window fits horizontally')
assert.ok(opened.y >= 0 && opened.y + opened.height <= 900, 'window fits vertically')
assert.equal(opened.maximized, false, 'wide viewport opens a floating window')

api.toggle()
assert.equal(store.getSnapshot().window.open, false, 'trigger closes the window')
api.toggle()
api.close()
assert.equal(store.getSnapshot().window.open, false, 'close() closes')
api.open()
assert.equal(store.getSnapshot().window.open, true, 'open() opens')

api.setWindow({ maximized: true })
assert.equal(store.getSnapshot().window.maximized, true, 'maximize')
api.setWindow({ maximized: false })
assert.equal(store.getSnapshot().window.maximized, false, 'restore')

// Prompt list: add, newest first, update, remove, restore.
const first = api.addPrompt('First prompt')
const second = api.addPrompt('Second prompt')
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['Second prompt', 'First prompt'], 'newest first')
assert.equal(typeof first.id, 'string')
assert.notEqual(first.id, second.id)

api.updatePrompt(second.id, 'Second prompt, edited')
assert.equal(store.getSnapshot().prompts[0].text, 'Second prompt, edited', 'edit keeps the position')

api.removePrompt(second.id)
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['First prompt'], 'delete removes one')
api.restorePrompt({ ...second, text: 'Second prompt, edited' })
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['Second prompt, edited', 'First prompt'], 'undo restores at the front')
api.restorePrompt(second)
assert.equal(store.getSnapshot().prompts.length, 2, 'restore does not duplicate an id')
api.removePrompt(first.id)

// ------------------------------------------------------- send through a Session

sendLog.length = 0
const sent = await api.sendPrompt('chat-1', 'Hello from the list')
assert.deepEqual(plain(sent), { ok: true }, 'successful send')
const begin = sendLog.find(entry => entry.kind === 'begin')
assert.deepEqual(plain(begin.input), { mode: 'queue', text: 'Hello from the list', attachments: [] }, 'submission echo registered')
const promptCall = sendLog.find(entry => entry.kind === 'prompt')
assert.deepEqual(plain(promptCall.content), [{ type: 'text', text: 'Hello from the list' }], 'prompt content')
assert.equal(promptCall.mode, 'queue', 'queue mode')
assert.equal(promptCall.requestId, 'req-1', 'request id carried')
assert.equal(sendLog.some(entry => entry.kind === 'abandon'), false, 'accepted prompt is not abandoned')

sendLog.length = 0
promptResult = { ok: false, error: { code: 'x', message: 'boom' } }
const failed = await api.sendPrompt('chat-1', 'Will fail')
assert.deepEqual(plain(failed), { ok: false, code: 'failed', error: 'boom' }, 'failed send reports the error')
assert.equal(sendLog.some(entry => entry.kind === 'abandon'), true, 'failed prompt abandons the echo')

sendLog.length = 0
promptResult = { ok: true }
promptThrows = true
const thrown = await api.sendPrompt('chat-1', 'Throws')
assert.equal(thrown.ok, false, 'thrown prompt is reported')
assert.equal(thrown.code, 'failed')
assert.equal(sendLog.some(entry => entry.kind === 'abandon'), true, 'thrown prompt abandons the echo')
promptThrows = false

assert.deepEqual(plain(await api.sendPrompt(undefined, 'x')), { ok: false, code: 'no-chat' }, 'no chat')
assert.deepEqual(plain(await api.sendPrompt('missing', 'x')), { ok: false, code: 'no-chat' }, 'unknown chat')
assert.deepEqual(plain(await api.sendPrompt('chat-1', '   ')), { ok: false, code: 'empty' }, 'empty prompt refused')

// ---------------------------------------------------------- slash commands

// A command line is routed through the composer's submit, not session.prompt.
sendLog.length = 0
inputLog.length = 0
const commandResult = await api.sendPrompt('chat-1', '/compact')
assert.deepEqual(plain(commandResult), { ok: true }, 'command accepted')
assert.equal(sendLog.length, 0, 'command bypasses session.prompt')
assert.deepEqual(plain(inputLog), [
  { kind: 'draft', text: '/compact' },
  { kind: 'submit', mode: 'queue', source: 'click' },
], 'command goes through setDraft + submit')

// A subagent chat has no command surface: the line is a plain prompt.
sendLog.length = 0
inputLog.length = 0
const subResult = await api.sendPrompt('sub-chat', '/compact')
assert.deepEqual(plain(subResult), { ok: true }, 'subagent chat accepts the line')
assert.equal(inputLog.length, 0, 'subagent chat does not use the composer')
assert.ok(sendLog.some(entry => entry.kind === 'prompt'), 'subagent chat goes through session.prompt')

// ------------------------------------------------------------- suggestions

// Slash commands: prefix matches first, catalog order kept, results cached.
const slashAll = await api.suggest('chat-1', { trigger: '/', query: '' }, undefined)
assert.equal(slashAll.length, 3, 'all commands listed')
assert.deepEqual(plain(slashAll.map(row => row.kind)), ['command', 'command', 'command'])
assert.equal(slashAll[0].label, '/compact')
const slashMo = await api.suggest('chat-1', { trigger: '/', query: 'mo' }, undefined)
assert.deepEqual(plain(slashMo.map(row => row.name)), ['model'], 'prefix match')
assert.equal(commandListCalls.length, 1, 'command catalog cached per chat')

// A subagent chat gets no command candidates and no catalog pull.
const slashSub = await api.suggest('sub-chat', { trigger: '/', query: '' }, undefined)
assert.deepEqual(plain(slashSub), [], 'no commands for a subagent chat')
assert.equal(commandListCalls.length, 1, 'subagent chat does not pull the catalog')

// @ references: files (quoted mentions for spaces, invalid paths dropped), then sessions.
const atAll = await api.suggest('chat-1', { trigger: '@', query: '' }, undefined)
const atRows = plain(atAll)
assert.deepEqual(atRows.map(row => row.label), ['README.md', 'src/', 'my file.txt', 'Session title', 'Other'], 'file rows then session rows')
assert.equal(atRows[0].mention, '@README.md')
assert.equal(atRows[1].mention, '@src/')
assert.equal(atRows[1].kind, 'directory')
assert.equal(atRows[2].mention, '@"my file.txt"', 'spaces use the quoted grammar')
assert.equal(atRows[3].kind, 'session')
assert.equal(atRows[3].mention, '@[Session title](dsh-session:s-1)')
assert.equal(atRows[4].detail, 'D:/work', 'other workspace shown')
assert.equal(atRows.some(row => row.label.startsWith('bad')), false, 'unrepresentable paths dropped')

// An explicitly opened quote keeps files only, with quoted mentions.
const atQuoted = await api.suggest('chat-1', { trigger: '@', query: 'README', quoted: true }, undefined)
const quotedRows = plain(atQuoted)
assert.equal(quotedRows.length, 3, 'quoted search lists files only')
assert.equal(quotedRows[0].mention, '@"README.md"', 'preserved quote')
assert.equal(quotedRows[0].kind, 'file')
assert.equal(quotedRows.some(row => row.kind === 'session'), false, 'no sessions in quoted mode')

// An aborted request yields nothing.
const aborted = new AbortController()
aborted.abort()
assert.deepEqual(plain(await api.suggest('chat-1', { trigger: '@', query: '' }, aborted.signal)), [], 'aborted suggestion')

// Without the remote gateway the plugin still works; suggestions just stay empty.
remoteEnabled = false
assert.deepEqual(plain(await api.suggest('chat-1', { trigger: '/', query: '' }, undefined)), [], 'no remote, no suggestions')
remoteEnabled = true

// ------------------------------------------------------------- persistence

await new Promise(resolve => setTimeout(resolve, 300))
const savedRaw = storage.get('dsh-plugin-deferred-prompts/state/v1')
assert.ok(typeof savedRaw === 'string', 'state persisted')
const saved = JSON.parse(savedRaw)
assert.equal(Array.isArray(saved.prompts), true, 'prompts array saved')
assert.equal(saved.prompts[0].text, 'Second prompt, edited', 'prompt text saved')
assert.equal(saved.window.open, true, 'window open state saved')
assert.equal(saved.window.maximized, false, 'window geometry saved')

// ------------------------------------------------------------- style contract

for (const className of ['dfp-trigger', 'dfp-badge', 'dfp-window', 'dfp-titlebar', 'dfp-body', 'dfp-list', 'dfp-card', 'dfp-btn', 'dfp-btn-primary', 'dfp-textarea', 'dfp-notice', 'dfp-empty', 'dfp-resize', 'dfp-suggest', 'dfp-suggest-row', 'dfp-card-foot', 'dfp-icon-btn', 'dfp-spin', 'dfp-more', 'dfp-count']) {
  assert.ok(source.includes(`.${className}`), `stylesheet defines .${className}`)
  assert.ok(source.includes(className), `markup uses ${className}`)
}
assert.ok(source.includes('pointerEvents'), 'layer opts out of pointer events')
assert.ok(source.includes("resize:none"), 'textarea does not carry a second resize handle')
assert.ok(!/\bimport\s/.test(source), 'client bundle has no ESM imports')
assert.ok(!/<[a-z][a-z0-9]*[\s>]/i.test(source.replace(/`[\s\S]*?`/g, '')), 'no JSX in the bundle')

console.log('deferred-prompts smoke test: OK')
console.log(`  registrations: ${registrations.map(entry => entry.options.name).join(', ')}`)
console.log(`  dictionary keys: ${enKeys.length} x ${Object.keys(locales).length} locales`)
