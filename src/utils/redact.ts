export function redactAuthHeader(headers: Record<string, string>): Record<string, string> {
  const redacted = { ...headers };
  for (const key of Object.keys(redacted)) {
    const lowerKey = key.toLowerCase();
    if (lowerKey === "authorization" || lowerKey === "x-api-key") {
      redacted[key] = "[REDACTED]";
    }
  }
  return redacted;
}

export function redactRequestBody(body: string): string {
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify(redactObject(parsed), null, 2);
  } catch {
    return "[UNPARSABLE BODY]";
  }
}

export function redactResponseBody(body: string): string {
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify(redactObject(parsed), null, 2);
  } catch {
    return "[UNPARSABLE BODY]";
  }
}

function redactObject(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(redactObject);

  const redacted: Record<string, any> = {};
  const sensitiveKeys = [
    "authorization",
    "api_key",
    "apikey",
    "apiKey",
    "access_token",
    "accessToken",
    "secret",
    "password",
    "token",
    "key",
    "auth",
    "credential",
  ];

  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (sensitiveKeys.some(sensitive => lowerKey.includes(sensitive))) {
      redacted[key] = "[REDACTED]";
    } else if (typeof value === "object" && value !== null) {
      redacted[key] = redactObject(value);
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

export function safeLogRequest(body: string, headers: Record<string, string>): { body: string; headers: Record<string, string> } {
  return {
    body: redactRequestBody(body),
    headers: redactAuthHeader(headers),
  };
}

export function safeLogError(body: string, headers: Record<string, string>, error: string): string {
  const { body: safeBody, headers: safeHeaders } = safeLogRequest(body, headers);
  return `Request body: ${safeBody}\nHeaders: ${JSON.stringify(safeHeaders)}\nError: ${error}`;
}