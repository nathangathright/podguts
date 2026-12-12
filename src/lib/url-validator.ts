const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "[::1]",
  "metadata.google.internal",
  "169.254.169.254",
]);

const BLOCKED_TLD = [".local", ".internal", ".localhost"];

export function validateUrl(input: string): { valid: true; url: string } | { valid: false; error: string } {
  let raw = input.trim();
  if (!raw) {
    return { valid: false, error: "Please enter a URL." };
  }

  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { valid: false, error: "That doesn't look like a valid URL." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, error: "Only http and https URLs are supported." };
  }

  const hostname = parsed.hostname.toLowerCase();

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return { valid: false, error: "Internal addresses are not allowed." };
  }

  if (BLOCKED_TLD.some((tld) => hostname.endsWith(tld))) {
    return { valid: false, error: "Internal addresses are not allowed." };
  }

  // Block private IP ranges
  if (/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname)) {
    return { valid: false, error: "Private IP addresses are not allowed." };
  }

  return { valid: true, url: parsed.toString() };
}
