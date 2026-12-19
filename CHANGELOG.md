# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.0.0 - 2026-12-19

### Added

- A bookmark control in the chat header that opens one floating deferred-prompts
  window; saved prompts are counted in its badge.
- A prompt list: add, edit, delete, and send in one click. The list and the
  window geometry persist in local storage; the window remembers its open state
  and stays open while you move between chats.
- Sending goes through the Session prompt path (`beginSubmission` + `prompt`,
  queue mode) and targets the chat in the main view; a successful send removes
  the entry and offers a short undo.
- The window frame matches the other plugin windows: drag, resize, maximize,
  close.
- English, Russian, and Chinese copy.
