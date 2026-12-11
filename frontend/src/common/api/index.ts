// Unified export surface for the API layer.
//
// Pages and components import only from `@/common/api` and never reference
// internal modules through relative paths, so the implementation can be
// replaced later without touching call sites.
export { request, resolveApiUrl } from "./rest-client";
export type { HttpMethod, RequestOptions } from "./rest-client";
export { endpoints } from "./endpoints";
export {
  createIdentity,
  destroyIdentity,
  renewIdentity,
  updateIdentityName,
} from "./identity";
export {
  createRoom,
  destroyRoom,
  getRoomDetail,
  joinRoom,
  leaveRoom,
  listRooms,
} from "./rooms";
export { listRoomMessages, sendRoomMessage } from "./room-messages";
export { openRoomStream } from "./room-stream";
export type { RoomStreamHandlers } from "./room-stream";
export { addRoomMember, removeRoomMember } from "./room-members";
export { getRoomSummary, regenerateRoomSummary } from "./room-summary";
export {
  createConversation,
  getConversationDetail,
  leaveConversation,
  listConversations,
} from "./conversations";
export {
  listConversationMessages,
  sendConversationMessage,
} from "./conversation-messages";
export { openConversationStream } from "./conversation-stream";
export type { ConversationStreamHandlers } from "./conversation-stream";
export {
  createAgent,
  destroyAgent,
  getAgentDetail,
  listAgents,
} from "./agents";
export { listAgentMessages, sendAgentMessage } from "./agent-messages";
export { openAgentStream } from "./agent-stream";
export type { AgentStreamHandlers } from "./agent-stream";
export { ApiError } from "./types";
export type {
  AgentCreationPayload,
  AgentDestructionPayload,
  AgentDetailPayload,
  AgentListPayload,
  AgentMessageCreationPayload,
  AgentMessageListPayload,
  AgentMessageView,
  AgentTypingEvent,
  AgentView,
  AiTypingEvent,
  ChatMessageView,
  ConversationCreationPayload,
  ConversationDetailPayload,
  ConversationInvalidatedEvent,
  ConversationLeavePayload,
  ConversationListPayload,
  ConversationMemberView,
  ConversationMessageCreationPayload,
  ConversationMessageListPayload,
  ConversationMessageView,
  ConversationSummary,
  ConversationView,
  DestroyIdentityPayload,
  IdentityPayload,
  MemberJoinedEvent,
  MemberLeftEvent,
  MessageCreationPayload,
  MessageListPayload,
  MessageSenderKind,
  MessageStatus,
  MessageView,
  RoomCreationPayload,
  RoomDestroyPayload,
  RoomDestroyedEvent,
  RoomDetailPayload,
  RoomJoinPayload,
  RoomLeavePayload,
  RoomListPayload,
  RoomMemberAdditionPayload,
  RoomMemberKind,
  RoomMemberRemovalPayload,
  RoomMemberView,
  RoomSummary,
  RoomSummaryContentPayload,
  RoomSummaryContentView,
  RoomView,
  UserView,
} from "./types";
export type { ResponseEnvelope } from "./response-envelope";
export {
  RESPONSE_CODE_BAD_REQUEST,
  RESPONSE_CODE_CONFLICT,
  RESPONSE_CODE_FORBIDDEN,
  RESPONSE_CODE_INTERNAL_ERROR,
  RESPONSE_CODE_NOT_FOUND,
  RESPONSE_CODE_SUCCESS,
  RESPONSE_CODE_TOO_MANY_REQUESTS,
  RESPONSE_CODE_UNAUTHORIZED,
} from "./error-codes";
export {
  FALLBACK_MESSAGE,
  MALFORMED_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  resolveMessage,
} from "./messages";
