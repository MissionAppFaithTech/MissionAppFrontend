const NAME = 'ma:session';

/** One per tab: a channel never hears itself, so the tab that changed does not check. */
let channel: BroadcastChannel | null | undefined;
const open = () =>
  (channel ??= typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NAME));

/**
 * Tells the other tabs that the session cookies changed. It says nothing else: each tab
 * asks the server what is there now, and a forged message only causes that question.
 */
export const announceSessionChange = () => open()?.postMessage('changed');

/** @returns Stops listening. */
export function onSessionChange(listener: () => void): () => void {
  const tabs = open();
  tabs?.addEventListener('message', listener);
  return () => tabs?.removeEventListener('message', listener);
}
