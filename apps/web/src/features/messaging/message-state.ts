import type { ConversationItem, MessageItem } from './messaging-client';

export type DisplayMessage = MessageItem & {
  delivery?: 'sending' | 'failed';
};

/** Keep the server's order when a refreshed first page overlaps older pages. */
export function mergeConversationPages(
  first: ConversationItem[],
  remainder: ConversationItem[],
): ConversationItem[] {
  const seen = new Set<string>();
  return [...first, ...remainder].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function mergeMessages(
  current: DisplayMessage[],
  incoming: DisplayMessage[],
): DisplayMessage[] {
  const byId = new Map<string, DisplayMessage>();
  const byClient = new Map<string, string>();
  for (const message of [...current, ...incoming]) {
    const key = `${message.senderId}:${message.clientMessageId}`;
    const previousId = byClient.get(key);
    if (previousId && previousId !== message.id) byId.delete(previousId);
    byId.set(message.id, message);
    byClient.set(key, message.id);
  }
  return [...byId.values()].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}
