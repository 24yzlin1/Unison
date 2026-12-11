// API path constants.
//
// Paths do NOT include the `/api` prefix: the request client owns the prefix,
// and writing `/api` here would produce a doubled prefix.
// TODO(member B/D, P2 3.5): unify the replay cursor name to `after` and add
// `PUT /rooms/:roomId/cursor` and `PUT /conversations/:conversationId/cursor`
// for lastSeenSequenceNumber. Keep Last-Event-ID as the SSE reconnect header.
export const endpoints = {
  health: () => "/health",
  identity: () => "/identity",
  identityRenew: () => "/identity/renew",
  identityName: () => "/identity/name",
  rooms: () => "/rooms",
  room: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}`,
  roomJoin: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/join`,
  roomLeave: (roomId: string) => `/rooms/${encodeURIComponent(roomId)}/leave`,
  roomMembers: (roomId: string) =>
    `/rooms/${encodeURIComponent(roomId)}/members`,
  roomMember: (roomId: string, memberKind: string, memberId: string) =>
    `/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(memberKind)}/${encodeURIComponent(memberId)}`,
  roomSummary: (roomId: string) =>
    `/rooms/${encodeURIComponent(roomId)}/summary`,
  roomMessages: (roomId: string, afterSequence: number, limit: number) =>
    `/rooms/${encodeURIComponent(roomId)}/messages?afterSequence=${afterSequence}&limit=${limit}`,
  roomMessageCreate: (roomId: string) =>
    `/rooms/${encodeURIComponent(roomId)}/messages`,
  roomStream: (roomId: string, afterSequence: number) =>
    `/rooms/${encodeURIComponent(roomId)}/stream?afterSequence=${afterSequence}`,
  conversations: () => "/conversations",
  conversation: (conversationId: string) =>
    `/conversations/${encodeURIComponent(conversationId)}`,
  conversationLeave: (conversationId: string) =>
    `/conversations/${encodeURIComponent(conversationId)}/leave`,
  conversationMessages: (
    conversationId: string,
    afterSequence: number,
    limit: number,
  ) =>
    `/conversations/${encodeURIComponent(conversationId)}/messages?afterSequence=${afterSequence}&limit=${limit}`,
  conversationMessageCreate: (conversationId: string) =>
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
  conversationStream: (conversationId: string, afterSequence: number) =>
    `/conversations/${encodeURIComponent(conversationId)}/stream?afterSequence=${afterSequence}`,
  agents: () => "/agents",
  agent: (agentId: string) => `/agents/${encodeURIComponent(agentId)}`,
  agentMessages: (agentId: string, afterSequence: number, limit: number) =>
    `/agents/${encodeURIComponent(agentId)}/messages?afterSequence=${afterSequence}&limit=${limit}`,
  agentMessageCreate: (agentId: string) =>
    `/agents/${encodeURIComponent(agentId)}/messages`,
  agentStream: (agentId: string, afterSequence: number) =>
    `/agents/${encodeURIComponent(agentId)}/stream?afterSequence=${afterSequence}`,
} as const;
