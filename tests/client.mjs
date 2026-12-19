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
const skillListCalls = []
// How the Host gateway is reachable from this Client context:
// 'dotted' − each Remote namespace is its own service `remote.<name>` (the real mount);
// 'proxy' − only the `remote` object with namespace properties;
// 'off' − no Remote gateway at all.
let remoteMode = 'dotted'
let skillsEnabled = true
const remote = {
  skills: {
    list: async (request, signal) => {
      skillListCalls.push(String(request?.sessionId))
      if (String(request?.sessionId) === 'chat-many') {
        return {
          ok: true,
          value: { skills: Array.from({ length: 25 }, (_, i) => ({ name: `skill-${i}`, description: 'skill', modelInvocable: true })) },
        }
      }
      if (String(request?.sessionId) === 'chat-ctrl') {
        return {
          ok: true,
          value: {
            skills: ['skill-packed-pinned', 'skill-in-pack', 'skill-b', 'skill-pinned', 'skill-hidden', 'skill-loose']
              .map(name => ({ name, description: `desc ${name}`, modelInvocable: name !== 'skill-pinned' })),
          },
        }
      }
      return {
        ok: true,
        value: {
          skills: [
            { name: 'ui-ux-pro-max', description: 'UI/UX design intelligence', modelInvocable: true },
            { name: 'dsh-doc', description: 'DSH facts', modelInvocable: false },
            { name: 'compact', description: 'Skill sharing a host command name', modelInvocable: true },
          ],
        },
      }
    },
  },
  commands: {
    list: async (sessionId) => {
      commandListCalls.push(String(sessionId))
      if (String(sessionId) === 'chat-many') {
        return { ok: true, value: Array.from({ length: 25 }, (_, i) => ({ name: `cmd-${i}`, description: 'command' })) }
      }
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
  get: name => {
    if (remoteMode === 'off') return undefined
    if (name === 'remote') {
      return remoteMode === 'proxy'
        ? {
          commands: remote.commands,
          fileReferences: remote.fileReferences,
          sessionReferenceResolver: remote.sessionReferenceResolver,
          skills: skillsEnabled ? remote.skills : undefined,
        }
        : {}
    }
    if (remoteMode === 'dotted' && name.startsWith('remote.')) {
      const key = name.slice('remote.'.length)
      if (key === 'skills' && !skillsEnabled) return undefined
      return remote[key]
    }
    return undefined
  },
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

assert.deepEqual(plain(store.getSnapshot().windows), {}, 'no chat windows at start')
assert.equal(store.getSnapshot().prompts.length, 0, 'no prompts at start')

api.toggle('chat-1')
const opened = store.getSnapshot().windows['chat-1']
assert.equal(opened?.open, true, 'trigger opens the chat window')
assert.equal(store.getSnapshot().windows['chat-2'], undefined, 'another chat is untouched')
assert.equal(notifications, 1, 'store notified')
assert.ok(opened.width > 0 && opened.height > 0, 'window has a size')
assert.ok(opened.x >= 0 && opened.x + opened.width <= 1440, 'window fits horizontally')
assert.ok(opened.y >= 0 && opened.y + opened.height <= 900, 'window fits vertically')
assert.equal(opened.maximized, false, 'wide viewport opens a floating window')

// Each chat owns its window: open state and geometry stay separate.
api.open('chat-2')
assert.equal(store.getSnapshot().windows['chat-2'].open, true, 'second chat opens its own window')
api.setWindow('chat-2', { x: 10, y: 20, width: 500, height: 400 })
assert.equal(store.getSnapshot().windows['chat-1'].x, opened.x, 'chat-2 geometry does not leak into chat-1')
assert.equal(store.getSnapshot().windows['chat-2'].x, 10, 'chat-2 geometry applied')
api.close('chat-1')
assert.equal(store.getSnapshot().windows['chat-1'].open, false, 'chat-1 window closes')
assert.equal(store.getSnapshot().windows['chat-2'].open, true, 'chat-2 window stays open')
api.toggle('chat-1')
assert.equal(store.getSnapshot().windows['chat-1'].open, true, 'chat-1 window opens again')

// No chat id, no window.
api.open(undefined)
api.toggle(undefined)
api.close(undefined)
assert.deepEqual(plain(Object.keys(store.getSnapshot().windows).sort()), ['chat-1', 'chat-2'], 'window requires a chat id')

// Maximize is per chat too.
api.setWindow('chat-1', { maximized: true })
assert.equal(store.getSnapshot().windows['chat-1'].maximized, true, 'maximize chat-1')
assert.equal(store.getSnapshot().windows['chat-2'].maximized, false, 'chat-2 keeps its own frame')
api.setWindow('chat-1', { maximized: false })
assert.equal(store.getSnapshot().windows['chat-1'].maximized, false, 'restore chat-1')

// The overlay renders only the current chat's own open window.
const renderLayer = (byId) => overlay[0].component({
  api,
  t: key => key,
  usePrompts: selector => selector(store.getSnapshot()),
  useSessions: selector => selector({ byId }),
})
const main1 = {
  'chat-1': { retainedBy: { mainView: 1 } },
  'chat-2': { retainedBy: { mainView: 0 } },
}
const main2 = {
  'chat-1': { retainedBy: { mainView: 0 } },
  'chat-2': { retainedBy: { mainView: 1 } },
}
const layer1 = renderLayer(main1)
assert.ok(layer1 !== null, 'chat-1 shows its open window')
assert.equal(layer1.children[0].props.chatId, 'chat-1', 'window belongs to chat-1')
assert.equal(layer1.children[0].props.frame.open, true, 'window gets its own frame')
const layer2 = renderLayer(main2)
assert.ok(layer2 !== null, 'chat-2 shows its own open window')
assert.equal(layer2.children[0].props.chatId, 'chat-2', 'window belongs to chat-2')
assert.notEqual(layer1.children[0].props.frame, layer2.children[0].props.frame, 'frames are separate objects')
api.close('chat-2')
assert.equal(renderLayer(main2), null, 'closed chat window does not render')
assert.ok(renderLayer(main1) !== null, 'chat-1 window still renders after chat-2 closes')

// The header trigger toggles the window of the chat whose header it is.
const actionNode = header[0].component({
  api,
  t: key => key,
  usePrompts: selector => selector(store.getSnapshot()),
  sessionId: 'chat-1',
})
assert.equal(actionNode.props['aria-pressed'], true, 'header trigger shows open state of its chat')
actionNode.props.onClick()
assert.equal(store.getSnapshot().windows['chat-1'].open, false, 'header trigger closes its chat window')
assert.equal(store.getSnapshot().windows['chat-2'].open, false, 'header trigger does not touch other chats')
actionNode.props.onClick()
assert.equal(store.getSnapshot().windows['chat-1'].open, true, 'header trigger reopens its chat window')

// Prompt list: chronological queue (oldest first, newest at the bottom).
const first = api.addPrompt('First prompt')
const second = api.addPrompt('Second prompt')
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['First prompt', 'Second prompt'], 'oldest first, newest last')
assert.equal(typeof first.id, 'string')
assert.notEqual(first.id, second.id)

api.updatePrompt(second.id, 'Second prompt, edited')
assert.equal(store.getSnapshot().prompts[1].text, 'Second prompt, edited', 'edit keeps the position')
assert.equal(store.getSnapshot().prompts[0].text, 'First prompt', 'edit does not reorder')

api.removePrompt(second.id)
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['First prompt'], 'delete removes one')
api.restorePrompt({ ...second, text: 'Second prompt, edited' })
assert.deepEqual(plain(store.getSnapshot().prompts.map(prompt => prompt.text)), ['First prompt', 'Second prompt, edited'], 'undo restores in chronological order')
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

// Slash menu: host commands merged with skills from the skills namespace,
// fuzzy-ranked by name, prefix hits first; both catalogs cached per chat.
const slashAll = await api.suggest('chat-1', { trigger: '/', query: '' }, undefined)
assert.deepEqual(plain(slashAll.map(row => row.kind)), ['command', 'command', 'command', 'skill', 'skill'], 'commands first, then skills')
assert.deepEqual(plain(slashAll.map(row => row.group)), ['commands', 'commands', 'commands', 'skills', 'skills'], 'rows carry their menu section')
assert.deepEqual(plain(slashAll.map(row => row.label)), ['/compact', '/model', '/permission', '/ui-ux-pro-max', '/dsh-doc'])
assert.equal(slashAll.filter(row => row.name === 'compact').length, 1, 'a skill shadowed by a host command is hidden')
assert.equal(slashAll[4].userOnly, true, 'model-invocation-disabled skill flagged')
assert.equal(slashAll[4].detail, 'DSH facts')
const slashMod = await api.suggest('chat-1', { trigger: '/', query: 'mod' }, undefined)
assert.deepEqual(plain(slashMod.map(row => row.name)), ['model'], 'prefix match')
const slashFuzzy = await api.suggest('chat-1', { trigger: '/', query: 'uxpr' }, undefined)
assert.deepEqual(plain(slashFuzzy.map(row => row.name)), ['ui-ux-pro-max'], 'skill matched by subsequence')
const slashSkill = await api.suggest('chat-1', { trigger: '/', query: 'dsh' }, undefined)
assert.deepEqual(plain(slashSkill.map(row => row.name)), ['dsh-doc'], 'skill search')
assert.equal(commandListCalls.length, 1, 'command catalog cached per chat')
assert.equal(skillListCalls.length, 1, 'skill catalog cached per chat')

// Without the skills namespace the command list still works.
skillsEnabled = false
const slashNoSkills = await api.suggest('chat-1', { trigger: '/', query: 'mod' }, undefined)
assert.deepEqual(plain(slashNoSkills.map(row => row.name)), ['model'], 'commands survive a missing skills service')
skillsEnabled = true

// A subagent chat gets no slash candidates and no catalog pull.
const slashSub = await api.suggest('sub-chat', { trigger: '/', query: '' }, undefined)
assert.deepEqual(plain(slashSub), [], 'no commands for a subagent chat')
assert.equal(commandListCalls.length, 1, 'subagent chat does not pull the command catalog')
assert.equal(skillListCalls.length, 1, 'subagent chat does not pull the skill catalog')

// Large catalogs are listed in full: commands and skills are capped
// separately, so a big command list cannot push the skills out of the menu.
const slashMany = await api.suggest('chat-many', { trigger: '/', query: '' }, undefined)
assert.equal(slashMany.length, 50, '25 commands + 25 skills listed')
assert.equal(slashMany[0].name, 'cmd-0', 'commands first')
assert.equal(slashMany[24].name, 'cmd-24')
assert.equal(slashMany[25].group, 'skills', 'skills follow the commands')
assert.equal(slashMany[25].name, 'skill-0')
assert.equal(slashMany[49].name, 'skill-24', 'last skill is not truncated')
assert.equal(commandListCalls.length, 2, 'chat-many pulls its own catalog')
assert.equal(skillListCalls.length, 2, 'chat-many pulls its own skill catalog')

// ------------------------------ @local/dsh-skills-control integration ---------

// Its organization state is read from the Host route, the same one its own
// client uses. No fetch → no organization (flat list, no `/skills` row).
assert.equal(typeof sandbox.fetch, 'undefined', 'sandbox has no fetch before the control tests')
const flat = await api.suggest('chat-ctrl', { trigger: '/', query: '' }, undefined)
assert.deepEqual(plain(flat.filter(row => row.kind === 'skill').map(row => row.name)),
  ['skill-packed-pinned', 'skill-in-pack', 'skill-b', 'skill-pinned', 'skill-hidden', 'skill-loose'], 'flat skill list without skills-control')
assert.equal(flat.some(row => row.name === 'skills'), false, 'no /skills row without skills-control')

const controlPayload = {
  version: 1,
  packs: [
    { id: 'pack-a', name: 'Pack A', skills: ['skill-packed-pinned', 'skill-in-pack'], pinned: true },
    { id: 'pack-b', name: 'Pack B', skills: ['skill-b'], pinned: false },
  ],
  pinnedSkills: ['skill-pinned'],
  hiddenSkills: ['skill-hidden'],
}
let controlEnabled = false
sandbox.fetch = async (url) => {
  if (controlEnabled && String(url) === 'api/skills-control/state') {
    return { ok: true, status: 200, json: async () => controlPayload }
  }
  return { ok: false, status: 404, json: async () => ({}) }
}

// A broken/absent route keeps the plain flat list (and no /skills row).
const broken = await api.suggest('chat-ctrl', { trigger: '/', query: '' }, undefined)
assert.equal(broken.some(row => row.name === 'skills'), false, 'no /skills row when the state route fails')
assert.deepEqual(plain(broken.filter(row => row.kind === 'skill').map(row => row.name)),
  ['skill-packed-pinned', 'skill-in-pack', 'skill-b', 'skill-pinned', 'skill-hidden', 'skill-loose'], 'flat list when the state route fails')

controlEnabled = true
const ctrlAll = await api.suggest('chat-ctrl', { trigger: '/', query: '', hiddenPackLabel: 'Hidden' }, undefined)
const ctrlLabels = ctrlAll.map(row => (row.hiddenPack === true ? '<hidden-pack>' : row.label))
assert.deepEqual(plain(ctrlLabels), ['/compact', '/model', '/permission', '/skills', 'Pack A', '/skill-pinned', 'Pack B', '/skill-loose', '<hidden-pack>'], 'pinned packs, pinned skills, packs, loose skills, hidden pack')
assert.deepEqual(plain(ctrlAll.map(row => row.group)),
  ['commands', 'commands', 'commands', 'commands', 'pinnedPacks', 'pinnedSkills', 'packs', 'skills', 'hidden'], 'control sections')
const skillsCommand = ctrlAll.find(row => row.name === 'skills')
assert.equal(skillsCommand?.manageSkills, true, '/skills manager row flagged')
assert.equal(skillsCommand?.kind, 'command')
const packA = ctrlAll.find(row => row.label === 'Pack A')
assert.deepEqual(plain({ kind: packA.kind, mention: packA.mention, count: packA.count, drill: packA.drill, sectioned: packA.sectioned, group: packA.group }),
  { kind: 'pack', mention: '/pack-a/', count: 2, drill: true, sectioned: true, group: 'pinnedPacks' }, 'pack row drills into /pack-a/')
const hiddenPack = ctrlAll.find(row => row.hiddenPack === true)
assert.deepEqual(plain({ kind: hiddenPack.kind, mention: hiddenPack.mention, count: hiddenPack.count }),
  { kind: 'pack', mention: '/~hidden/', count: 1 }, 'hidden pack row')
const pinnedSkill = ctrlAll.find(row => row.name === 'skill-pinned')
assert.equal(pinnedSkill?.userOnly, true, 'skill row keeps the user-only flag')
assert.equal(pinnedSkill?.sectioned, true, 'organized skill rows are sectioned')
assert.equal(ctrlAll.some(row => row.name === 'skill-hidden'), false, 'hidden skill is not listed loose')
assert.equal(ctrlAll.find(row => row.name === 'skill-loose')?.group, 'skills', 'loose skill row')

// Typing a query searches every non-hidden skill, including pack members.
const searched = await api.suggest('chat-ctrl', { trigger: '/', query: 'packed', hiddenPackLabel: 'Hidden' }, undefined)
assert.deepEqual(plain(searched.filter(row => row.kind === 'skill').map(row => row.name)), ['skill-packed-pinned'], 'query finds a skill inside a pack')

// `/pack-a/` scopes the list to that pack's skills.
const packScope = await api.suggest('chat-ctrl', { trigger: '/', query: 'pack-a/', hiddenPackLabel: 'Hidden' }, undefined)
assert.deepEqual(plain(packScope.map(row => row.name)), ['skill-packed-pinned', 'skill-in-pack'], 'pack scope lists its skills')
assert.equal(packScope[0].group, 'skills', 'pack scope rows carry the skills group')
assert.equal(packScope[0].sectioned, false, 'pack scope rows are not sectioned')

// `/~hidden/` shows only hidden skills; a hidden query finds the Hidden pack too.
const hiddenScope = await api.suggest('chat-ctrl', { trigger: '/', query: '~hidden/', hiddenPackLabel: 'Hidden' }, undefined)
assert.deepEqual(plain(hiddenScope.map(row => row.name)), ['skill-hidden'], 'hidden scope lists hidden skills')
assert.equal(hiddenScope[0].group, 'hidden')
assert.equal(hiddenScope[0].sectioned, false)
const hiddenSearch = await api.suggest('chat-ctrl', { trigger: '/', query: 'hidden', hiddenPackLabel: 'Hidden' }, undefined)
assert.equal(hiddenSearch.some(row => row.hiddenPack === true), true, 'query finds the Hidden pack')
assert.equal(hiddenSearch.find(row => row.name === 'skill-hidden')?.group, 'hidden', 'matching hidden skill found by query')
controlEnabled = false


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
assert.deepEqual(atRows.map(row => row.group), ['files', 'files', 'files', 'sessions', 'sessions'], 'reference rows carry their section')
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

// The `remote` object with namespace properties is also accepted (proxy shape).
remoteMode = 'proxy'
const proxied = plain(await api.suggest('chat-1', { trigger: '@', query: '' }, undefined))
assert.ok(proxied.some(row => row.kind === 'session'), 'proxy-shaped remote still lists references')
remoteMode = 'dotted'

// Without the remote gateway the plugin still works; suggestions just stay empty.
remoteMode = 'off'
assert.deepEqual(plain(await api.suggest('chat-1', { trigger: '/', query: '' }, undefined)), [], 'no remote, no command suggestions')
assert.deepEqual(plain(await api.suggest('chat-1', { trigger: '@', query: '' }, undefined)), [], 'no remote, no reference suggestions')
remoteMode = 'dotted'

// ------------------------------------------------------------- persistence

await new Promise(resolve => setTimeout(resolve, 300))
const savedRaw = storage.get('dsh-plugin-deferred-prompts/state/v1')
assert.ok(typeof savedRaw === 'string', 'state persisted')
const saved = JSON.parse(savedRaw)
assert.equal(Array.isArray(saved.prompts), true, 'prompts array saved')
assert.equal(saved.prompts[0].text, 'Second prompt, edited', 'prompt text saved')
assert.equal(saved.windows['chat-1'].open, true, 'chat-1 window open state saved')
assert.equal(saved.windows['chat-1'].maximized, false, 'chat-1 geometry saved')
assert.equal(saved.windows['chat-2'].open, false, 'chat-2 window closed state saved')

// ------------------------------------------------------------- style contract

for (const className of ['dfp-trigger', 'dfp-badge', 'dfp-window', 'dfp-titlebar', 'dfp-body', 'dfp-list', 'dfp-card', 'dfp-btn', 'dfp-btn-primary', 'dfp-textarea', 'dfp-notice', 'dfp-empty', 'dfp-resize', 'dfp-suggest', 'dfp-suggest-row', 'dfp-suggest-head', 'dfp-card-foot', 'dfp-icon-btn', 'dfp-spin', 'dfp-more', 'dfp-count']) {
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
