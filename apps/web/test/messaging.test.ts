import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { AuthClient } from '../src/features/auth/auth-client';
import {
  MessagingClient,
  parseMessage,
} from '../src/features/messaging/messaging-client';
import { RealtimeClient } from '../src/features/realtime/realtime-provider';
import {
  mergeConversationPages,
  mergeMessages,
} from '../src/features/messaging/message-state';
import type { ConversationItem } from '../src/features/messaging/messaging-client';
import type { Socket } from 'socket.io-client';

const ids = {
  conversation: '10000000-0000-4000-8000-000000000001',
  message: '20000000-0000-4000-8000-000000000001',
  client: '30000000-0000-4000-8000-000000000001',
  sender: '40000000-0000-4000-8000-000000000001',
};

test('messaging client preserves clientMessageId across retry and parses durable message', async () => {
  const calls: { url: string; body: string | null }[] = [];
  const auth = new AuthClient(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/refresh'))
      return json({ accessToken: 'token', expiresIn: 300 });
    calls.push({
      url,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    return json(message());
  });
  const api = new MessagingClient(auth);
  await api.send(ids.conversation, ids.client, 'hello');
  await api.send(ids.conversation, ids.client, 'hello');
  assert.equal(calls.length, 2);
  assert.deepEqual(
    calls.map((call) => JSON.parse(call.body ?? '{}').clientMessageId),
    [ids.client, ids.client],
  );
});

test('message parser rejects private/malformed identities and keeps redaction explicit', () => {
  assert.equal(
    parseMessage({
      ...message(),
      body: null,
      deletedAt: new Date().toISOString(),
    }).body,
    null,
  );
  assert.throws(() => parseMessage({ ...message(), senderId: 'invalid' }));
  assert.equal(
    'sellerEmail' in
      parseMessage({ ...message(), sellerEmail: 'private@example.test' }),
    false,
  );
});

test('messaging client exposes the server-authoritative read-only state', async () => {
  const auth = new AuthClient(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/refresh'))
      return json({ accessToken: 'token', expiresIn: 300 });
    return json({
      id: ids.conversation,
      canSend: false,
      listing: {
        kind: 'UNAVAILABLE',
        listingId: '70000000-0000-4000-8000-000000000001',
        title: 'Removed listing',
        sellerEmail: 'private@example.test',
      },
      participants: [],
    });
  });
  const detail = await new MessagingClient(auth).detail(ids.conversation);
  assert.equal(detail.canSend, false);
  assert.equal(detail.listing.kind, 'UNAVAILABLE');
  assert.equal('sellerEmail' in detail.listing, false);
});

test('inbox normalizes the backend public card type and drops private extras', async () => {
  const auth = new AuthClient(async (input) => {
    if (String(input).endsWith('/auth/refresh'))
      return json({ accessToken: 'token', expiresIn: 300 });
    return json({
      items: [
        {
          id: ids.conversation,
          listing: {
            type: 'VEHICLE',
            listingId: ids.conversation,
            title: 'Car',
            exactPoint: [1, 2],
          },
          otherParticipant: { id: ids.sender, displayName: 'Seller' },
          lastMessage: null,
          unreadCount: 0,
          activityAt: '2026-10-10T10:00:00.000Z',
          canSend: true,
        },
      ],
      page: { hasNextPage: false, nextCursor: null },
    });
  });
  const page = await new MessagingClient(auth).conversations();
  assert.deepEqual(page.items[0]?.listing, {
    kind: 'VEHICLE',
    listingId: ids.conversation,
    title: 'Car',
  });
});

test('realtime client uses browser origin, refreshes once and logout clears the socket', async () => {
  const socket = new FakeSocket();
  const forced: boolean[] = [];
  let socketUrl = '';
  const client = new RealtimeClient(
    async (force) => {
      forced.push(force === true);
      return 'access-token';
    },
    (url) => {
      socketUrl = url;
      return socket as unknown as Socket;
    },
    () => 'https://marketplace.example.test',
  );
  await client.connect();
  assert.equal(socketUrl, 'https://marketplace.example.test/realtime');
  assert.equal(socket.connectCount, 1);
  socket.trigger('disconnect', 'io server disconnect');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(forced, [true]);
  assert.equal(socket.connectCount, 2);
  socket.trigger('disconnect', 'io server disconnect');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(forced, [true]);
  client.disconnect();
  assert.equal(socket.disconnectCount, 1);
});

test('a late refresh cannot reopen a retired socket or disconnect a new account', async () => {
  for (const failed of [false, true]) {
    const old = new FakeSocket();
    const current = new FakeSocket();
    const sockets = [old, current];
    let finish!: () => void;
    const client = new RealtimeClient(
      () =>
        new Promise<string>((resolve, reject) => {
          finish = () =>
            failed ? reject(new Error('expired')) : resolve('old');
        }),
      () => sockets.shift() as unknown as Socket,
      () => 'https://marketplace.example.test',
    );
    let messages = 0;
    client.on('message:new', () => messages++);
    await client.connect();
    old.trigger('connect_error');
    client.disconnect();
    await client.connect();
    finish();
    await Promise.resolve();
    old.trigger('message:new');
    current.trigger('message:new');
    assert.equal(messages, 1);
    assert.equal(old.connectCount, 1);
    assert.equal(current.disconnectCount, 0);
    assert.equal(client.isConnected(), true);
    client.disconnect();
  }
});

test('optimistic and durable realtime copies merge by client id and remain ordered', () => {
  const optimistic = {
    ...message(),
    id: ids.client,
    delivery: 'sending' as const,
  };
  const durable = message();
  const earlier = {
    ...message(),
    id: '50000000-0000-4000-8000-000000000001',
    clientMessageId: '60000000-0000-4000-8000-000000000001',
    createdAt: '2026-09-25T09:00:00.000Z',
  };
  const merged = mergeMessages([optimistic], [durable, durable, earlier]);
  assert.deepEqual(
    merged.map((row) => row.id),
    [earlier.id, durable.id],
  );
  assert.equal(merged[1]?.delivery, undefined);
});

test('inbox reconciliation preserves backend first-page order and loaded older rows without duplicates', () => {
  const row = (id: string): ConversationItem => ({
    id,
    listing: { kind: 'VEHICLE', listingId: ids.conversation, title: 'Car' },
    otherParticipant: { id: ids.sender, displayName: 'Seller' },
    lastMessage: null,
    unreadCount: 0,
    activityAt: '2026-10-10T10:00:00.000Z',
    canSend: true,
  });
  const a = row('10000000-0000-4000-8000-000000000011');
  const b = row('10000000-0000-4000-8000-000000000012');
  const c = row('10000000-0000-4000-8000-000000000013');
  assert.deepEqual(
    mergeConversationPages([b, a], [a, c]).map((item) => item.id),
    [b.id, a.id, c.id],
  );
});

class FakeSocket {
  connected = false;
  connectCount = 0;
  disconnectCount = 0;
  private readonly listeners = new Map<
    string,
    Set<(...args: unknown[]) => void>
  >();

  on(event: string, listener: (...args: unknown[]) => void) {
    const listeners = this.listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }

  off(event: string, listener: (...args: unknown[]) => void) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  connect() {
    this.connectCount += 1;
    this.connected = true;
    return this;
  }

  disconnect() {
    this.disconnectCount += 1;
    this.connected = false;
    return this;
  }

  timeout() {
    return { emit: () => undefined };
  }

  trigger(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((listener) => listener(...args));
  }
}

function message() {
  return {
    id: ids.message,
    conversationId: ids.conversation,
    senderId: ids.sender,
    clientMessageId: ids.client,
    body: 'hello',
    createdAt: '2026-09-25T10:00:00.000Z',
    editedAt: null,
    deletedAt: null,
  };
}
function json(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
