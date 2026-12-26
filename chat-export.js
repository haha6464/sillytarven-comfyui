// Portable JSONL + original-image export. ZIP entries use STORE to avoid recompressing images.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function parseImageSelection(text) {
  if (!String(text || '').trim()) return null;
  const parts = String(text).trim().split(/[,，、\s]+/).filter(Boolean);
  if (parts.some(part => !/^\d+$/.test(part) || !Number.isSafeInteger(Number(part)) || Number(part) < 1)) {
    throw new Error('图片序号请填写正整数，用逗号分隔，例如 1 或 1,3。');
  }
  return [...new Set(parts.map(Number))].sort((a, b) => a - b);
}

class StoredZip {
  constructor() { this.parts = []; this.directory = []; this.offset = 0; }
  add(path, blob, bytes) {
    const name = encoder.encode(path);
    if (this.directory.length >= 65535 || blob.size > 0xffffffff || this.offset + blob.size + name.length + 30 > 0xffffffff) {
      throw new Error('导出内容超过单个 ZIP 支持的大小，请减少选择的图片序号。');
    }
    const checksum = crc32(bytes);
    const local = new Uint8Array(30 + name.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true); // UTF-8 filenames.
    header.setUint16(12, 0x21, true); // 1980-01-01, a valid ZIP DOS date.
    header.setUint32(14, checksum, true);
    header.setUint32(18, blob.size, true);
    header.setUint32(22, blob.size, true);
    header.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const entry = new DataView(central.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x800, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, checksum, true);
    entry.setUint32(20, blob.size, true);
    entry.setUint32(24, blob.size, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(38, path.endsWith('/') ? 0x10 : 0, true);
    entry.setUint32(42, this.offset, true);
    central.set(name, 46);
    this.parts.push(local, blob);
    this.directory.push(central);
    this.offset += local.length + blob.size;
  }
  finish() {
    const size = this.directory.reduce((sum, entry) => sum + entry.length, 0);
    if (this.offset + size > 0xffffffff) throw new Error('ZIP 文件过大，请减少选择的图片序号。');
    const end = new Uint8Array(22);
    const header = new DataView(end.buffer);
    header.setUint32(0, 0x06054b50, true);
    header.setUint16(8, this.directory.length, true);
    header.setUint16(10, this.directory.length, true);
    header.setUint32(12, size, true);
    header.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...this.directory, end], { type: 'application/zip' });
  }
}

function checkCancelled(signal) {
  if (signal?.aborted) throw new DOMException('导出已取消。', 'AbortError');
}

function imageSignature(bytes) {
  if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { extension: 'png', width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { extension: 'jpg' };
  const prefix = new TextDecoder().decode(bytes.subarray(0, 12));
  if (prefix.startsWith('RIFF') && prefix.endsWith('WEBP')) return { extension: 'webp' };
  if (/^GIF8[79]a/.test(prefix) && bytes.length >= 10) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { extension: 'gif', width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  throw new Error('文件不是可识别的 PNG、JPEG、WebP 或 GIF 图片。');
}

async function inspectImage(blob, bytes) {
  const info = imageSignature(bytes);
  if ((!info.width || !info.height) && typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    info.width = bitmap.width; info.height = bitmap.height;
    bitmap.close();
  }
  return info;
}

function sourceImages(message) {
  if (Array.isArray(message.extra?.sceneDrawImages)) return message.extra.sceneDrawImages;
  return message.extra?.sceneDrawImage ? [{ url: message.extra.sceneDrawImage, prompt: message.extra.sceneDrawPrompt || '' }] : [];
}

// Keep message text, swipes and other extensions, but do not retain links to unpackaged plugin images.
function clearGalleryLinks(value) {
  if (!value || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (['sceneDrawImages', 'sceneDrawImage', 'sceneDrawImageIndex'].includes(key)) delete value[key];
    else clearGalleryLinks(value[key]);
  }
}

function imageRecord(image, info, path, index) {
  const saved = image.config;
  const hasSavedSize = Number.isFinite(saved?.width) && saved.width > 0 && Number.isFinite(saved?.height) && saved.height > 0;
  const config = hasSavedSize ? JSON.parse(JSON.stringify(saved)) : { width: info.width ?? null, height: info.height ?? null };
  return {
    url: path, sourceImageIndex: index + 1, prompt: image.prompt ?? null,
    config, configSource: hasSavedSize ? 'image_generation' : 'image_dimensions',
    imageSize: { width: info.width ?? null, height: info.height ?? null }
  };
}

async function fetchImage(url, signal) {
  const source = new URL(url, location.href);
  if (!['http:', 'https:', 'data:', 'blob:'].includes(source.protocol)) throw new Error('不支持的图片地址。');
  const response = await fetch(source.href, { signal, credentials: source.origin === location.origin ? 'same-origin' : 'omit', priority: 'high' });
  if (!response.ok) throw new Error('图片读取失败（HTTP ' + response.status + '）。');
  return response.blob();
}

/** Each source message is retained; selection uses the original 1-based gallery positions. */
export async function buildChatArchive({ messages, chatInfo, selection = null, signal, onProgress = () => {}, loadImage = fetchImage }) {
  const chosen = selection === null ? null : new Set(parseImageSelection(selection.join(',')));
  const output = JSON.parse(JSON.stringify(messages));
  const originalIndices = output.map(message => (Number(message.extra?.sceneDrawImageIndex) || 0) + 1);
  const queue = [];
  output.forEach((message, messageIndex) => {
    if (message.is_user || message.is_system) return;
    sourceImages(message).forEach((image, imageIndex) => {
      if (chosen === null || chosen.has(imageIndex + 1)) queue.push({ image, imageIndex, messageIndex });
    });
  });
  output.forEach(clearGalleryLinks);
  const zip = new StoredZip();
  zip.add('images/', new Blob([]), new Uint8Array());
  const packed = new Map();
  let completed = 0, fallbackDimensions = 0;
  onProgress({ completed, total: queue.length });
  for (const { image, imageIndex, messageIndex } of queue) {
    checkCancelled(signal);
    if (typeof image?.url !== 'string' || !image.url) throw new Error('消息 ' + messageIndex + ' 的第 ' + (imageIndex + 1) + ' 张图片地址无效。');
    let file = packed.get(image.url);
    if (!file) {
      try {
        const blob = await loadImage(image.url, signal);
        checkCancelled(signal);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const info = await inspectImage(blob, bytes);
        checkCancelled(signal);
        const path = 'images/message-' + String(messageIndex).padStart(6, '0') + '-image-' + String(imageIndex + 1).padStart(3, '0') + '.' + info.extension;
        zip.add(path, blob, bytes);
        file = { path, info };
        packed.set(image.url, file);
      } catch (error) {
        checkCancelled(signal);
        throw new Error('消息 ' + messageIndex + ' 的第 ' + (imageIndex + 1) + ' 张图片未能导出：' + error.message);
      }
    }
    const record = imageRecord(image, file.info, file.path, imageIndex);
    if (record.configSource === 'image_dimensions') fallbackDimensions++;
    const extra = output[messageIndex].extra ||= {};
    (extra.sceneDrawImages ||= []).push(record);
    completed++;
    onProgress({ completed, total: queue.length });
    // Release the current byte buffer and let mobile browsers paint progress / process cancellation.
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  checkCancelled(signal);
  output.forEach((message, index) => {
    const images = message.extra?.sceneDrawImages;
    if (!images?.length) return;
    const originalIndex = originalIndices[index];
    const current = Math.max(0, images.findIndex(image => image.sourceImageIndex === originalIndex));
    message.extra.sceneDrawImageIndex = current;
    message.extra.sceneDrawImage = images[current].url;
  });
  const metadata = JSON.parse(JSON.stringify(chatInfo.metadata || {}));
  clearGalleryLinks(metadata);
  const header = {
    user_name: chatInfo.userName || '', character_name: chatInfo.characterName || '',
    create_date: output[0]?.send_date || new Date().toISOString(), chat_metadata: metadata,
    scene_draw_export: {
      version: 1, chat_id: chatInfo.chatId, exported_at: new Date().toISOString(),
      image_selection: chosen === null ? null : [...chosen], message_count: output.length,
      image_count: packed.size, image_reference_count: queue.length, image_dimensions_fallback_count: fallbackDimensions
    }
  };
  const jsonl = [header, ...output].map(value => JSON.stringify(value)).join('\n') + '\n';
  const bytes = encoder.encode(jsonl);
  zip.add('chat.jsonl', new Blob([bytes]), bytes);
  checkCancelled(signal);
  return { blob: zip.finish(), imageCount: packed.size, referenceCount: queue.length, fallbackDimensions };
}

export function downloadArchive(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 160) + '.zip';
  document.body.append(link);
  link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
