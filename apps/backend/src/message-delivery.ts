import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { openInviteMembership } from "./open-invite-membership.js";

const socketGuide = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const staffRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST", "CLEANER"] as const;

type LiveSocket = {
  userId: string;
  send: (text: string) => void;
};

const listeners = new Map<string, Set<LiveSocket>>();

export type CommittedMessage = {
  conversationId: string;
  messageId: string;
  messageText: string;
  senderUserId: string;
  recipientUserIds: string[];
};

/** Tell connected participants about a message after its transaction has committed. */
export function publishCommittedMessage(event: CommittedMessage): void {
  const body = JSON.stringify({
    type: "message",
    conversationId: event.conversationId,
    messageId: event.messageId,
    messageText: event.messageText,
    senderUserId: event.senderUserId,
  });
  for (const userId of event.recipientUserIds) {
    for (const listener of listeners.get(userId.toLowerCase()) ?? []) listener.send(body);
  }
}

export function attachMessageSocket(server: Server): void {
  server.on("upgrade", (request, socket, head) => {
    const path = (request.url ?? "").split("?")[0];
    if (path !== "/conversations/live") return;
    acceptSocket(request, socket, head);
  });
}

function acceptSocket(request: IncomingMessage, socket: Duplex, head: Buffer): void {
  const key = request.headers["sec-websocket-key"];
  if (typeof key !== "string" || key.trim() === "") {
    socket.destroy();
    return;
  }
  const accept = createHash("sha1").update(key.trim() + socketGuide).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let pending: Buffer<ArrayBufferLike> = Buffer.from(head);
  let userId: string | null = null;
  const live: LiveSocket = {
    userId: "",
    send: (text) => writeText(socket, text),
  };
  const take = (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    const consumed = consumeFrames(pending);
    pending = consumed.rest;
    for (const frame of consumed.frames) {
      if (frame.opcode === 8) {
        socket.end();
        return;
      }
      if (frame.opcode !== 1 || userId !== null) continue;
      void authorise(frame.text).then((opened) => {
        if (opened === null) {
          socket.end();
          return;
        }
        userId = opened;
        live.userId = opened;
        const current = listeners.get(opened) ?? new Set<LiveSocket>();
        current.add(live);
        listeners.set(opened, current);
        live.send(JSON.stringify({ type: "ready" }));
      });
    }
  };
  socket.on("data", take);
  socket.on("close", () => {
    if (userId === null) return;
    listeners.get(userId)?.delete(live);
  });
  socket.on("error", () => {
    socket.destroy();
  });
  if (head.length > 0) take(Buffer.alloc(0));
}

async function authorise(text: string): Promise<string | null> {
  let body: { sessionId?: unknown; membershipId?: unknown };
  try {
    body = JSON.parse(text) as { sessionId?: unknown; membershipId?: unknown };
  } catch {
    return null;
  }
  const opened = await openInviteMembership(body.sessionId, body.membershipId, new Date(), staffRoles);
  if ("error" in opened) return null;
  return opened.userId.toLowerCase();
}

function consumeFrames(buffer: Buffer): { frames: Array<{ opcode: number; text: string }>; rest: Buffer } {
  const frames: Array<{ opcode: number; text: string }> = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.length - offset < 2) break;
    const lead = buffer[offset] ?? 0;
    const flags = buffer[offset + 1] ?? 0;
    const opcode = lead & 0x0f;
    const masked = (flags & 0x80) !== 0;
    let length = flags & 0x7f;
    let cursor = offset + 2;
    if (length === 126) {
      if (buffer.length - cursor < 2) break;
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (length === 127) {
      if (buffer.length - cursor < 8) break;
      const wide = buffer.readBigUInt64BE(cursor);
      if (wide > BigInt(Number.MAX_SAFE_INTEGER)) break;
      length = Number(wide);
      cursor += 8;
    }
    const maskLength = masked ? 4 : 0;
    if (buffer.length - cursor < maskLength + length) break;
    const mask = buffer.subarray(cursor, cursor + maskLength);
    const payload = Buffer.from(buffer.subarray(cursor + maskLength, cursor + maskLength + length));
    if (masked) {
      for (let index = 0; index < payload.length; index += 1) {
        payload[index] = (payload[index] ?? 0) ^ (mask[index % 4] ?? 0);
      }
    }
    frames.push({ opcode, text: payload.toString("utf8") });
    offset = cursor + maskLength + length;
  }
  return { frames, rest: buffer.subarray(offset) };
}

function writeText(socket: Duplex, text: string): void {
  const payload = Buffer.from(text);
  const header = payload.length < 126
    ? Buffer.from([0x81, payload.length])
    : Buffer.from([0x81, 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
  try {
    socket.write(Buffer.concat([header, payload]));
  } catch {
    socket.destroy();
  }
}
