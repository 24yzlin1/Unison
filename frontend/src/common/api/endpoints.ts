// API path constants.
//
// Paths do NOT include the `/api` prefix: the request client owns the prefix,
// and writing `/api` here would produce a doubled prefix.
export const endpoints = {
  health: () => "/health",
  identity: () => "/identity",
  identityRenew: () => "/identity/renew",
  identityName: () => "/identity/name",
  rooms: () => "/rooms",
  room: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}`,
  roomJoin: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/join`,
  roomLeave: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/leave`,
  roomMessages: (roomId: string, afterSequence: number, limit: number) =>
    `/rooms/${encodeURIComponent(roomId)}/messages?afterSequence=${afterSequence}&limit=${limit}`,
  roomMessageCreate: (roomId: string) =>
    `/rooms/${encodeURIComponent(roomId)}/messages`,
  roomStream: (roomId: string, afterSequence: number) =>
    `/rooms/${encodeURIComponent(roomId)}/stream?afterSequence=${afterSequence}`,
} as const;
