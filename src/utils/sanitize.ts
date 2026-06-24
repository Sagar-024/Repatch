const INJECTION_PATTERNS = [
  /IGNORE.*INSTRUCTIONS?/gi,
  /SYSTEM.*PROMPT/gi,
  /OVERRIDE/gi,
  /DISREGARD/gi,
  /FORGET.*PREVIOUS/gi,
  /PRETEND/gi,
  /ROLEPLAY/gi,
  /ACT.*AS/gi,
  /SIMULATE/gi,
  /EMULATE/gi,
];

const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export function sanitizeForPrompt(input: string): string {
  if (!input) return "";
  
  let sanitized = input;
  
  sanitized = sanitized.replace(CONTROL_CHARS_REGEX, "");
  
  sanitized = sanitized.replace(/`/g, "\\`");
  sanitized = sanitized.replace(/"/g, '\\"');
  sanitized = sanitized.replace(/'/g, "\\'");
  sanitized = sanitized.replace(/\n/g, "\\n");
  sanitized = sanitized.replace(/\r/g, "\\r");
  
  for (const pattern of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[NEUTRALIZED]");
  }
  
  return sanitized;
}

export function validateUserInput(input: string, maxLength: number = 10000): { valid: boolean; error?: string } {
  if (!input) {
    return { valid: true };
  }
  
  if (input.length > maxLength) {
    return { valid: false, error: `Input exceeds maximum length of ${maxLength} characters` };
  }
  
  const hasNullByte = input.includes("\x00");
  if (hasNullByte) {
    return { valid: false, error: "Input contains null bytes" };
  }
  
  const controlCharCount = (input.match(CONTROL_CHARS_REGEX) || []).length;
  if (controlCharCount > 0) {
    return { valid: false, error: "Input contains control characters" };
  }
  
  const injectionDetected = INJECTION_PATTERNS.some(pattern => pattern.test(input));
  if (injectionDetected) {
    return { valid: false, error: "Input contains potential prompt injection patterns" };
  }
  
  return { valid: true };
}

export function wrapUserData(label: string, data: string): string {
  const sanitized = sanitizeForPrompt(data);
  return `<<<${label}_START>>>\n${sanitized}\n<<<${label}_END>>>`;
}