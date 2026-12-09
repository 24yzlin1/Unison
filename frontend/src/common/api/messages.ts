// User-facing messages for transport and business failures.
// The backend keeps its own error text in English; this table provides the
// Chinese copy the interface shows.
export const NETWORK_ERROR_MESSAGE =
  "无法连接后端服务，请确认服务已启动后重试。";

export const MALFORMED_RESPONSE_MESSAGE = "服务器返回的数据格式不正确。";

export const FALLBACK_MESSAGE = "请求失败，请稍后重试。";

const RESPONSE_CODE_MESSAGES: Record<number, string> = {
  400: "请求参数不正确。",
  401: "会话已失效，请刷新页面。",
  403: "没有权限执行该操作。",
  404: "请求的资源不存在。",
  409: "当前操作与已有状态冲突。",
  429: "操作过于频繁，请稍后再试。",
  500: "服务器暂时无法处理请求。",
};

const BACKEND_MESSAGE_TRANSLATIONS: Record<string, string> = {
  "The session is missing or has expired.": "会话已失效，请刷新页面。",
  "The session has expired.": "会话已过期，请刷新页面。",
  "The device secret must be between 16 and 256 characters.":
    "设备密钥长度不合法。",
  "The endpoint does not exist.": "请求的接口不存在。",
};

export function resolveMessage(code: number, message: string): string {
  const translatedMessage: string | undefined =
    BACKEND_MESSAGE_TRANSLATIONS[message];
  if (translatedMessage !== undefined) {
    return translatedMessage;
  }
  if (message.trim().length > 0) {
    return message;
  }
  return RESPONSE_CODE_MESSAGES[code] ?? FALLBACK_MESSAGE;
}
