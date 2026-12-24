/**
 * Keep-alive frames. The Durable Object answers these byte-for-byte without waking up,
 * so both sides must use exactly these strings.
 */
export const WS_PING = '{"kind":"PING","ts":0}';
export const WS_PONG = '{"type":"PONG","ts":0}';

/** Application close codes after which the client must not reconnect with the same session. */
export const WS_CLOSE_INVALID_SESSION = 4001;
export const WS_CLOSE_REMOVED = 4003;
export const WS_CLOSE_ROOM_NOT_FOUND = 4004;
