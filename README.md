# Deferred prompts

[![CI](https://github.com/OWNER/dsh-plugin-deferred-prompts/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/dsh-plugin-deferred-prompts/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![DSH 0.2.2-rc.5+](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4f46e5)

A floating window where you keep prompts you do not want to forget, and send any
of them to the current chat with one click.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 with the Web GUI (the Desktop app or `dsh web`).
- Node.js 20+ only for the optional smoke test; the plugin itself has no
  dependencies and no build step.

## Install

Requires DeepSeek Harness 0.2.2-rc.5 or newer with the Web GUI. The browser
bundle is plain `client.js`; nothing is compiled and the plugin has no npm
dependencies.

**From GitHub.** In DSH open **Plugins → Add plugin**, paste the repository
link, and install:

```
https://github.com/OWNER/dsh-plugin-deferred-prompts
```

When the install finishes, choose **Enable now** (or keep **Deferred prompts** switched
on in **Plugins**). Append `#v1.4.0` to pin the release, or `#<full commit>` to
pin a commit — a commit pin is what lets the plugin manager offer updates later.

**From a clone.** Clone this repository and in DSH open **Plugins → Add plugin**
and give the absolute path to the folder that contains `package.json`.

## Use it

1. In any chat, press the **bookmark button** in the chat header (after the
   subagent and background-job buttons). Its badge counts the saved prompts.
2. Write a prompt in the field at the bottom and press **Add prompt** (or
   `Ctrl+Enter`). It joins the list at the bottom; the pencil loads it back into
   the field, the trash removes it. Long prompts clamp behind **Show more**.

The list is a queue: the oldest prompt stays at the top and each new one goes to
the bottom. Undo puts a deleted prompt back in its original place.

3. Press **Send** on a prompt: it goes to the chat open in the main view. Plain
   text arrives as a queued message, exactly like a typed prompt. A line that
   starts with `/` is submitted through the composer, so slash commands
   (`/compact`, `/model`, ...) run the same way they do when typed in the chat.
   After a successful send the entry leaves the list and a short notice offers
   **Undo**.

The window is draggable, resizable (the bottom-right corner is the only resize
handle; the text field grows with its content), maximizable (button or
double-click on the title), and closes with the cross.

Every chat has its own window: opening, closing, moving, or resizing it happens
only for the chat you are in. When you switch chats the window hides, and when
you come back to a chat it shows again where you left it; the bookmark button
in a chat header reflects and toggles that chat's window. The prompt list itself
is shared between chats (one list for all chats). Window frames and the prompt
list are stored in the browser's local storage, so both survive reloads and
restarts; every send targets the chat that is current at that moment.

### `/` and `@` suggestions

While you type, the editor offers the same candidates the composer offers:

- `/` at the start of the text lists the chat's host slash commands and skills
  (the same pair the composer's slash menu merges: the command catalog plus the
  `skills` catalog; skills are matched by a name subsequence, prefix hits first,
  and a skill that shares a name with a host command resolves to the command);
  picking inserts `/name `;
- `@` anywhere after a space lists files, folders, and sessions from the Host;
  picking inserts the plain mention text (`@path`, `@"path with spaces"`,
  `@[title](dsh-session:...)`). A folder inserts its `@dir/` mention and keeps
  the list open so you can descend another level.

`Up`/`Down` move the highlight, `Enter` or `Tab` inserts, `Escape` closes the
list, and clicking a row inserts it. A line starting with `/` followed by
arguments (like `/goal ...`) is left alone, as in the chat.

The list is the whole menu, not a sample: every host command and every skill the
chat's composer would offer is there, and the popup scrolls through them. With
an empty query the rows are grouped under section headings (Commands, Skills,
Files, Sessions); typing a query narrows the rows and drops the headings.

Suggestions need the Web GUI's Host gateway (`remote.commands`, `remote.skills`,
`remote.fileReferences`, `remote.sessionReferenceResolver`); without it the
window works as usual and the list simply stays empty.

### Skills control (`@local/dsh-skills-control`)

When the optional **Skill control** plugin is installed, the `/` chooser follows
its organization: the window reads the plugin's state from its Host route
(`api/skills-control/state`, cached for a few seconds) and lays the skills out
the way the composer does. **Pinned packs** come first, then **pinned skills**,
**packs**, loose **skills**, and the **Hidden** pack last. A pack row shows how
many skills it holds and drills into `/pack-id/` (backspace to go back); typing a
query searches every non-hidden skill, including pack members; `/~hidden/` lists
the hidden skills. Hidden skills stay selectable and still work as a typed
`/name`. While the plugin is present its client-side `/skills` command also
appears in the Commands group: picking it and sending opens the manager dialog
through the composer.

Without the plugin (or when its route fails) the chooser falls back to the plain
flat skill list. Managing packs, pins, and visibility still happens in the
plugin's own manager dialog, not in this window.

## Limits

- The prompt list is shared (one list for all chats); each chat has its own
  window. Everything is local to this browser profile.
- Command lines execute through the composer's submit, which briefly uses the
  chat's composer input: a draft you had there is restored when the command
  finishes on an empty input, but a command that leaves a claim or popup open
  (for example `/model`) keeps the composer for itself.
- Suggestions reuse the composer's candidate sources, not its chip rendering:
  the text field holds plain `@...` mention text. A subagent chat has no command
  list, so a `/` line there is sent as a plain prompt.
- Only one prompt is sent at a time.
- These are in-app windows, not operating-system windows: they cannot be moved
  outside the application frame.

## Turn it off

Disable **Deferred prompts** on the **Plugins** page in the sidebar. The header button and the
window disappear; the saved prompts stay in local storage for when you enable it
again.

---

## Русский

Плавающее окно, в котором хранятся промпты, которые не хочется забыть; любой из
них отправляется в текущий чат одной кнопкой.

Установка: в DSH откройте «Плагины» → «Добавить плагин», вставьте
`https://github.com/OWNER/dsh-plugin-deferred-prompts` и подтвердите установку, затем включите
**Отложенные промпты**. Вместо ссылки можно указать путь к папке клона с `package.json`.

1. В любом чате нажмите кнопку-закладку в заголовке (после кнопок субагентов и
   фоновых задач). Счётчик на ней — сколько промптов сохранено.
2. Напишите промпт в поле внизу и нажмите «Добавить» (или `Ctrl+Enter`). Он
   появится в списке внизу; карандаш вернёт его в поле, корзина — уберёт.
   Длинный текст сворачивается под «Показать полностью».

Список — очередь: самый старый промпт сверху, каждый новый добавляется вниз.
«Вернуть» возвращает удалённый промпт на прежнее место.

3. Нажмите «Отправить» у нужного промпта: он уйдёт в чат, открытый в основном
   виде. Обычный текст — как сообщение в очередь, словно набранное вручную.
   Строка, начинающаяся с `/`, отправляется через композер, поэтому команды
   (`/compact`, `/model`, …) выполняются так же, как при вводе в чате. После
   успешной отправки запись исчезает из списка и ненадолго появляется «Вернуть».

Окно перетаскивается, меняет размер (правый нижний угол — единственный
маркер изменения размера, поле ввода растёт по содержимому), разворачивается
(кнопкой или двойным кликом по заголовку) и закрывается крестиком.

У каждого чата своё окно: его открытие, закрытие, положение и размер относятся
только к текущему чату. При переходе в другой чат окно скрывается, а при
возврате появляется там, где вы его оставили; кнопка-закладка в заголовке чата
показывает и переключает окно именно этого чата. Сам список промптов общий для
всех чатов. Кадры окон и список хранятся в локальном хранилище браузера и
переживают перезагрузку и перезапуск; отправка всегда идёт в чат, открытый в
этот момент.

### Подсказки `/` и `@`

Во время ввода редактор предлагает те же кандидаты, что и композер:

- `/` в начале текста — слэш-команды чата и скиллы (тот же набор, что
  объединяет слэш-меню композера: каталог команд плюс каталог `skills`; скиллы
  ищутся по подпоследовательности имени, совпадения с начала идут первыми, а
  скилл с тем же именем, что и команда, уступает команде); выбор вставляет
  `/name `;
- `@` после пробела — файлы, папки и сессии с хоста; выбор вставляет обычный
  текст упоминания (`@path`, `@"path with spaces"`, `@[title](dsh-session:...)`).
  Папка вставляет `@dir/` и оставляет список открытым, чтобы спуститься ниже.

`Up`/`Down` двигают выделение, `Enter` или `Tab` вставляют, `Escape` закрывает
список, клик по строке тоже вставляет. Строка с `/` и аргументами (например
`/goal ...`) не перехватывается, как и в чате.

Список — это всё меню, а не выборка: в нём все хост-команды и все скиллы,
которые предложил бы композер этого чата, список прокручивается. При пустом
запросе строки сгруппированы под заголовками (Команды, Скиллы, Файлы, Сессии);
набранный запрос сужает строки и убирает заголовки.

Подсказки требуют шлюз хоста (`remote.commands`, `remote.skills`,
`remote.fileReferences`, `remote.sessionReferenceResolver`); без него окно
работает как обычно, а список остаётся пустым.

### Управление скиллами (`@local/dsh-skills-control`)

Если установлен необязательный плагин **Skill control**, список `/` следует его
организации: окно читает состояние плагина с его хост-маршрута
(`api/skills-control/state`, кэш на несколько секунд) и раскладывает скиллы так
же, как композер. Сначала **закреплённые паки**, затем **закреплённые скиллы**,
**паки**, свободные **скиллы** и последним — пак **«Скрытые»**. У строки пака
видно число скиллов, а выбор открывает `/pack-id/` (Backspace — назад); запрос
ищет все нескрытые скиллы, включая скиллы внутри паков; `/~hidden/` показывает
скрытые. Скрытые скиллы остаются доступны для выбора и работают как набранное
`/name`. Пока плагин установлен, в группе «Команды» появляется его клиентская
команда `/skills`: выбор и отправка открывают диалог управления через композер.

Без плагина (или если его маршрут недоступен) список возвращается к плоскому
перечню скиллов. Создание паков, закрепление и видимость по-прежнему меняются в
собственном диалоге плагина, а не в этом окне.

Ограничения: список промптов общий для всех чатов, а окно у каждого чата своё;
всё локально для этого браузера; команды выполняются через отправку композера —
черновик в нём восстанавливается, если команда завершилась на пустом вводе, но
команда, оставившая claim или попап (например `/model`), забирает композер себе;
подсказки повторяют источники кандидатов, а не чипы композера — в поле лежит
обычный текст `@...`; в чате субагента команд нет, поэтому строка с `/` уйдёт
обычным промптом; одновременно отправляется только один промпт; это окно внутри
приложения, не окно ОС.

## Feedback

Found a bug or have an idea? Open an issue at
[github.com/OWNER/dsh-plugin-deferred-prompts/issues](https://github.com/OWNER/dsh-plugin-deferred-prompts/issues).

## Development

```sh
npm test
```

Runs `tests/client.mjs`: it loads the browser bundle in a VM with fake React,
Client context, Session, and remote services, then checks slot registrations,
dictionary parity, prompt editing, window state, persistence, the `/` candidate
query (commands merged with skills, ranking, caching, missing services) and the
`@` candidate query, the send paths (plain prompt, composer-routed command, and
their failures). No browser needed. The same checks run in CI on Node 20, 22, and 24.

## License

MIT - see [LICENSE](LICENSE).
