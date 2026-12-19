/**
 * Host half of the deferred-prompts bundle.
 *
 * The feature is entirely a Client one: a header control, a floating window in
 * `shell.overlay`, and a prompt list kept in the browser's local storage. Sending
 * a prompt calls the current Session's prompt path (`beginSubmission` + `prompt`)
 * so the message arrives like a normal typed prompt. The Host row exists so the
 * bundle has an installation entry and the Client half has an owner.
 */
export function apply() {}
