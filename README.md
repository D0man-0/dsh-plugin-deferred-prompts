# Deferred prompts

A floating window where you keep prompts you do not want to forget, and send any
of them to the current chat with one click.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 with the Web GUI (the Desktop app or `dsh web`).
- Node.js 20+ only for the optional smoke test; the plugin itself has no
  dependencies and no build step.

## Install

1. Clone this repository (or copy the folder that contains `package.json`).
2. In DSH open **Settings -> Plugins -> Add plugin** and pick that folder.
3. Keep **Deferred prompts** enabled in **Settings -> Plugins** (installing the
   bundle enables it).

The browser bundle is plain `client.js`; nothing is compiled.

## Use it

1. In any chat, press the **bookmark button** in the chat header (after the
   subagent and background-job buttons). Its badge counts the saved prompts.
2. Write a prompt in the field at the bottom and press **Add prompt** (or
   `Ctrl+Enter`). It joins the list; **Edit** loads it back into the field,
   **Delete** removes it.
3. Press **Send** on a prompt: it goes to the chat open in the main view as a
   queued message, exactly like a typed prompt. The entry leaves the list and a
   short notice offers **Undo**.

The window is draggable, resizable, maximizable (button or double-click on the
title), and closes with the cross. Its geometry and the prompt list are stored
in the browser's local storage, so both survive reloads and restarts; the window
stays open while you move between chats, and every send targets the chat that is
current at that moment.

## Limits

- The list is global (one list for all chats) and local to this browser profile.
- Prompts are sent through the Session prompt path, not the composer's command
  adjudication: a prompt that starts with `/` is sent as plain text, not run as a
  command.
- While a prompt is being sent, only one send at a time is allowed.
- These are in-app windows, not operating-system windows: they cannot be moved
  outside the application frame.

## Turn it off

Disable **Deferred prompts** in Settings -> Plugins. The header button and the
window disappear; the saved prompts stay in local storage for when you enable it
again.

---

## Русский

Плавающее окно, в котором хранятся промпты, которые не хочется забыть; любой из
них отправляется в текущий чат одной кнопкой.

1. В любом чате нажмите кнопку-закладку в заголовке (после кнопок субагентов и
   фоновых задач). Счётчик на ней — сколько промптов сохранено.
2. Напишите промпт в поле внизу и нажмите «Добавить» (или `Ctrl+Enter`). Он
   появится в списке; «Изменить» вернёт его в поле, «Удалить» — уберёт.
3. Нажмите «Отправить» у нужного промпта: он уйдёт в чат, открытый в основном
   виде, как обычное сообщение в очередь. Запись исчезнет из списка, и ненадолго
   появится «Вернуть».

Окно перетаскивается, меняет размер, разворачивается (кнопкой или двойным
кликом по заголовку) и закрывается крестиком. Геометрия и список промптов
хранятся в локальном хранилище браузера и переживают перезагрузку и перезапуск;
окно остаётся открытым при переходе между чатами, а отправка всегда идёт в чат,
открытый в этот момент.

Ограничения: список общий для всех чатов и локальный для этого браузера;
промпты отправляются путём сессии, а не через разбор команд композера — промпт,
начинающийся с `/`, уйдёт обычным текстом; одновременно отправляется только
один промпт; это окно внутри приложения, не окно ОС.

## Development

```sh
npm test
```

Runs `tests/client.mjs`: it loads the browser bundle in a VM with fake React,
Client context, and Session services, then checks slot registrations, dictionary
parity, prompt editing, window state, persistence, and the send path
(`beginSubmission` + `prompt`, error and no-chat handling). No browser needed.

## License

MIT - see [LICENSE](LICENSE).
