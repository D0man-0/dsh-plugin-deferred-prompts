<div align="center">

<img src="icon.svg" alt="" width="72" height="72" />

# Deferred prompts

Keep prompts you do not want to forget in a floating window, and send any of them
to the current chat with one click.

[![CI](https://github.com/D0man-0/dsh-plugin-deferred-prompts/actions/workflows/ci.yml/badge.svg)](https://github.com/D0man-0/dsh-plugin-deferred-prompts/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![DSH 0.2.2-rc.5+](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4f46e5)

[Features](#features) • [Install](#install) • [Usage](#usage) • [Limits](#limits) • [Русский](#русский) • [Development](#development)

</div>

A DeepSeek Harness (DSH) Web GUI plugin: a shared queue of prompts kept in a
floating window and sent to the chat in the main view in one click.

## Features

- **Prompt queue** — the oldest prompt stays at the top and new ones go to the
  bottom; add, edit, delete, and send in one click, with **Undo** after a send.
- **Sends like typed text** — plain text goes through the Session's prompt path as
  a queued message; a line starting with `/` is submitted through the composer, so
  slash commands run the way they do when typed in the chat.
- **`/` and `@` suggestions** — the same Host catalogs the composer uses: slash
  commands and skills, files, folders, and sessions, with section headings and
  keyboard navigation.
- **Skills control support** — optional `@local/dsh-skills-control` packs, pins,
  hidden skills, pack drill-down, and its `/skills` command.
- **Per-chat window** — every chat has its own window with remembered open state
  and geometry; the prompt list is shared, and both persist in local storage.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 or newer with the Web GUI (the Desktop app or
  `dsh web`).
- For suggestions: the Host gateway (`remote.commands`, `remote.skills`,
  `remote.fileReferences`, `remote.sessionReferenceResolver`). The window works
  without it; the suggestion list simply stays empty.
- Optional: `@local/dsh-skills-control` for skill packs, pins, and hidden skills.
- Node.js 20+ for the test suite only; the plugin is a plain browser bundle with
  no dependencies and no build step.

## Install

In DSH open **Plugins → Add plugin**, paste the repository link, and press
**Install**:

```
https://github.com/D0man-0/dsh-plugin-deferred-prompts
```

When the install finishes, choose **Enable now** (or keep **Deferred prompts**
switched on in **Plugins**). Append `#v1.4.0` to pin the release, or
`#<full commit>` to pin a commit — a commit pin is what lets the plugin manager
offer updates later.

From a clone, give the folder that contains `package.json` to **Plugins → Add
plugin** instead of the link.

## Usage

1. In any chat, press the **bookmark button** in the chat header (after the
   subagent and background-job buttons). Its badge counts the saved prompts.
2. Write a prompt in the field at the bottom and press **Add prompt** (or
   `Ctrl+Enter`). It joins the bottom of the list; the pencil loads it back into
   the field, the trash removes it. Long prompts clamp behind **Show more**.
3. Press **Send** on a prompt. It goes to the chat open in the main view: plain
   text arrives as a queued message exactly like a typed prompt, and a line
   starting with `/` is submitted through the composer so commands (`/compact`,
   `/model`, ...) run the way they do in the chat. After a successful send the
   entry leaves the list and a short notice offers **Undo**, which puts it back in
   its chronological place.

Only one prompt is sent at a time. The window has a single title bar: drag to
move, resize from the bottom-right corner (the text field grows with its content,
so the corner is the only resize handle), maximize with the first button (or
double-click the title), close with the cross.

### Per-chat windows

Every chat has its own window: opening, closing, moving, or resizing it affects
only the chat you are in. Switching chats hides it; returning shows it where you
left it. The header bookmark reflects and toggles the current chat's window. The
prompt list itself is shared between chats. Window frames and the prompt list are
stored in the browser's local storage, so both survive reloads and restarts; every
send targets the chat that is current at that moment.

### `/` and `@` suggestions

While you type, the editor offers the same candidates the composer offers:

- `/` at the start of the text lists the chat's slash commands and skills — the
  same pair the composer's slash menu merges (the command catalog plus the
  `skills` catalog). Skills are matched by a name subsequence, prefix hits first,
  and a skill that shares a name with a host command resolves to the command.
  Picking inserts `/name `.
- `@` after a space lists files, folders, and sessions from the Host; picking
  inserts the plain mention text (`@path`, `@"path with spaces"`,
  `@[title](dsh-session:...)`). A folder inserts its `@dir/` mention and keeps
  the list open so you can descend another level.

`Up`/`Down` move the highlight, `Enter` or `Tab` inserts, `Escape` closes the
list, and clicking a row inserts it. A line starting with `/` followed by
arguments (like `/goal ...`) is left alone, as in the chat.

The list is the whole menu, not a sample: every command and every skill the
chat's composer would offer is there, and the popup scrolls through them. With an
empty query the rows are grouped under section headings (Commands, Skills, Files,
Sessions); typing a query narrows the rows and drops the headings.

### Skills control (`@local/dsh-skills-control`)

When the optional **Skill control** plugin is installed, the `/` chooser follows
its organization: the window reads the plugin's state from its Host route
(`api/skills-control/state`, cached for a few seconds) and lays the skills out the
way the composer does.

- **Pinned packs** come first, then **pinned skills**, **packs**, loose
  **skills**, and the **Hidden** pack last.
- A pack row shows how many skills it holds and drills into `/pack-id/` (backspace
  to go back); a typed query searches every non-hidden skill, including pack
  members; `/~hidden/` lists hidden skills.
- Hidden skills stay selectable and still work as a typed `/name`.
- While the plugin is present, its client-side `/skills` command appears in the
  Commands group: picking it and sending opens its manager dialog through the
  composer.

Without the plugin (or when its route fails) the chooser falls back to the plain
flat skill list. Managing packs, pins, and visibility still happens in the
plugin's own manager dialog, not in this window.

## Limits

> [!IMPORTANT]
> These are in-app windows, not operating-system windows: they float over the app
> and stay inside the application frame, so they cannot be moved to a second
> monitor.

- The prompt list is shared (one list for all chats); each chat has its own
  window. Everything is stored in this browser profile.
- Command lines execute through the composer's submit, which briefly uses the
  chat's composer input: a draft there is restored when the command finishes on
  an empty input, but a command that leaves a claim or popup open (for example
  `/model`) keeps the composer for itself.
- Suggestions reuse the composer's candidate sources, not its chip rendering: the
  text field holds plain `@...` mention text.
- A subagent chat has no command list, so a `/` line there is sent as a plain
  prompt.

## Turn it off

Disable **Deferred prompts** on the **Plugins** page in the sidebar. The header
button and the window disappear; the saved prompts stay in local storage for when
you enable it again.

---

## Русский

Плагин для веб-интерфейса DeepSeek Harness: общая очередь промптов, которые не
хочется забыть, в плавающем окне; любой промпт отправляется в текущий чат одной
кнопкой.

### Установка

В DSH откройте «Плагины» → «Добавить плагин», вставьте
`https://github.com/D0man-0/dsh-plugin-deferred-prompts` (или укажите путь к папке
клона с `package.json`) и подтвердите установку; затем включите
**Отложенные промпты**.

### Использование

1. В любом чате нажмите кнопку-закладку в заголовке (после кнопок субагентов и
   фоновых задач). Счётчик на ней — сколько промптов сохранено.
2. Напишите промпт в поле внизу и нажмите «Добавить» (или `Ctrl+Enter`). Он
   появится внизу списка; карандаш вернёт его в поле, корзина — уберёт. Длинный
   текст сворачивается под «Показать полностью».
3. Нажмите «Отправить» у нужного промпта: он уйдёт в чат, открытый в основном
   виде. Обычный текст приходит как сообщение в очередь, словно набранное вручную;
   строка, начинающаяся с `/`, отправляется через композер, поэтому команды
   (`/compact`, `/model`, …) выполняются так же, как при вводе в чате. После
   успешной отправки запись исчезает из списка и ненадолго появляется «Вернуть» —
   она возвращает промпт на прежнее место в очереди.

Одновременно отправляется только один промпт. Окно перетаскивается за заголовок,
меняет размер за правый нижний угол (поле ввода растёт по содержимому, поэтому
угол — единственный маркер размера), разворачивается первой кнопкой (или двойным
кликом по заголовку) и закрывается крестиком.

Список — очередь: самый старый промпт сверху, каждый новый добавляется вниз.

### Окно у каждого чата своё

Открытие, закрытие, положение и размер окна относятся только к текущему чату:
при переходе в другой чат окно скрывается, при возврате появляется там, где вы
его оставили; кнопка-закладка в заголовке показывает и переключает окно именно
этого чата. Сам список промптов общий для всех чатов. Кадры окон и список
хранятся в локальном хранилище браузера и переживают перезагрузку и перезапуск;
отправка всегда идёт в чат, открытый в этот момент.

### Подсказки `/` и `@`

Во время ввода редактор предлагает те же кандидаты, что и композер:

- `/` в начале текста — слэш-команды чата и скиллы (тот же набор, что объединяет
  слэш-меню композера: каталог команд плюс каталог `skills`; скиллы ищутся по
  подпоследовательности имени, совпадения с начала идут первыми, а скилл с тем же
  именем, что и команда, уступает команде); выбор вставляет `/name `;
- `@` после пробела — файлы, папки и сессии с хоста; выбор вставляет обычный
  текст упоминания (`@path`, `@"path with spaces"`, `@[title](dsh-session:...)`).
  Папка вставляет `@dir/` и оставляет список открытым, чтобы спуститься ниже.

`Up`/`Down` двигают выделение, `Enter` или `Tab` вставляют, `Escape` закрывает
список, клик по строке тоже вставляет. Строка с `/` и аргументами (например
`/goal ...`) не перехватывается, как и в чате.

Список — это всё меню, а не выборка: в нём все команды и все скиллы, которые
предложил бы композер этого чата, список прокручивается. При пустом запросе строки
сгруппированы под заголовками (Команды, Скиллы, Файлы, Сессии); набранный запрос
сужает строки и убирает заголовки.

### Управление скиллами (`@local/dsh-skills-control`)

Если установлен необязательный плагин **Skill control**, список `/` следует его
организации: окно читает состояние плагина с его хост-маршрута
(`api/skills-control/state`, кэш на несколько секунд) и раскладывает скиллы так
же, как композер.

- Сначала **закреплённые паки**, затем **закреплённые скиллы**, **паки**,
  свободные **скиллы** и последним — пак **«Скрытые»**.
- У строки пака видно число скиллов, а выбор открывает `/pack-id/` (Backspace —
  назад); запрос ищет все нескрытые скиллы, включая скиллы внутри паков;
  `/~hidden/` показывает скрытые.
- Скрытые скиллы остаются доступны для выбора и работают как набранное `/name`.
- Пока плагин установлен, в группе «Команды» появляется его клиентская команда
  `/skills`: выбор и отправка открывают диалог управления через композер.

Без плагина (или если его маршрут недоступен) список возвращается к плоскому
перечню скиллов. Создание паков, закрепление и видимость по-прежнему меняются в
собственном диалоге плагина, а не в этом окне.

### Ограничения

> [!IMPORTANT]
> Это окна **внутри приложения**, а не окна ОС: они плавают поверх интерфейса и
> не выносятся на второй монитор.

Список промптов общий для всех чатов, а окно у каждого чата своё; всё локально
для этого браузера; команды выполняются через отправку композера — черновик в нём
восстанавливается, если команда завершилась на пустом вводе, но команда,
оставившая claim или попап (например `/model`), забирает композер себе; подсказки
повторяют источники кандидатов, а не чипы композера — в поле лежит обычный текст
`@...`; в чате субагента команд нет, поэтому строка с `/` уйдёт обычным промптом;
одновременно отправляется только один промпт.

## Development

```sh
npm test        # smoke test in a VM, no browser needed
npm run check   # syntax check + smoke test
```

`tests/client.mjs` loads the browser bundle in a VM with fake React, Client
context, Session, and remote services and checks slot registrations, dictionary
parity, prompt editing, window state, persistence, the `/` candidate query
(commands merged with skills, ranking, caching, missing services, skills-control
organization), the `@` candidate query, and the send paths. CI runs the same checks
on Node 20, 22, and 24.

## Feedback

Found a bug or have an idea? Open an issue at
[github.com/D0man-0/dsh-plugin-deferred-prompts/issues](https://github.com/D0man-0/dsh-plugin-deferred-prompts/issues).
