export class DocumentTooLargeError extends Error {
  readonly url: string;
  readonly isFeed: boolean;
  constructor(limit: number, url: string, isFeed: boolean) {
    super(`This document exceeds the ${limit / 1024 / 1024} MiB inspection limit.`);
    this.url = url;
    this.isFeed = isFeed;
  }
}

// Count the decoded response body too: Content-Length can be absent or describe compressed data.
export async function readDocument(response: Response, url: string, limit: number, expectFeed = false) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`The server returned HTTP ${response.status} for this URL.`);
  }
  const finalUrl = response.url || url;
  const type = response.headers.get("content-type") ?? "";
  const declaredTooLarge = Number(response.headers.get("content-length")) > limit;
  if (declaredTooLarge && (expectFeed || /^(?:application\/(?:rss\+xml|atom\+xml|xml)|text\/xml)(?:\s*;|$)/i.test(type))) {
    await response.body.cancel();
    throw new DocumentTooLargeError(limit, finalUrl, true);
  }
  const reader = response.body.getReader();
  try {
    const prefix = new Uint8Array(512);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < prefix.length) {
      const { done, value } = await reader.read();
      if (done) break;
      prefix.set(value.subarray(0, prefix.length - size), size);
      chunks.push(value);
      size += value.byteLength;
      if (declaredTooLarge && size && isFeedDocument({ url: finalUrl, type, text: new TextDecoder().decode(prefix.subarray(0, Math.min(size, 512))) })) break;
    }
    const header = prefix.subarray(0, Math.min(size, prefix.length));
    const bom = header[0] === 0xff && header[1] === 0xfe ? "utf-16le"
      : header[0] === 0xfe && header[1] === 0xff ? "utf-16be" : undefined;
    const preview = new TextDecoder(bom).decode(header);
    const isFeed = expectFeed || isFeedDocument({ url: finalUrl, type, text: preview });
    const tooLarge = () => new DocumentTooLargeError(limit, finalUrl, isFeed);
    if (declaredTooLarge || size > limit) throw tooLarge();

    const charset = bom ?? type.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1] ??
      preview.match(/^\s*<\?xml\s[^?]*?encoding=["']([^"']+)/i)?.[1];
    // Check the cap before decoding; oversized feeds should cost the Worker only a bounded read.
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw tooLarge();
      chunks.push(value);
    }
    try {
      const decoder = new TextDecoder(charset, { fatal: isFeed });
      const parts = chunks.map(chunk => decoder.decode(chunk, { stream: true }));
      chunks.length = 0;
      parts.push(decoder.decode());
      return { url: finalUrl, type, text: parts.join("") };
    } catch (cause) {
      throw new Error(`Cannot decode this document using ${charset ?? "UTF-8"}. Check its character encoding.`, { cause });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function isFeedDocument(doc: { type: string; text: string; url: string }) {
  // A stylesheet, XML declaration or comment may precede either RSS or XHTML.
  const start = doc.text.replace(/^(?:\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)+/u, "");
  if (/^<(?:[\w.-]+:)?(?:rss|feed|RDF)(?=[\s/>]|$)/i.test(start)) return true;
  if (/^<(?:!doctype\s+html|html|head|body)(?=[\s/>])/i.test(start)) return false;
  return /(?:rss|atom|xml)/i.test(doc.type.split(";")[0]) ||
    /^\s*<\?xml\b/i.test(doc.text) || /\.(?:rss|xml|atom)$/i.test(new URL(doc.url).pathname);
}
