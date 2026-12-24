// A small file for skinned meshes made by our own tools (dev/hands/): a JSON head, then the raw arrays. Pure, no three.js.
//   u32 length of the head | head (JSON, padded with spaces) | arrays, each starting on a multiple of 4 bytes
const TYPES = { Float32Array, Int16Array, Uint16Array, Uint32Array, Int8Array, Uint8Array };
const pad = (n) => (n + 3) & ~3;

/**
 * @param {{ arrays: Object<string, { array: ArrayBufferView, size: number, normalized?: boolean }>, info?: object }} model
 *   arrays: attributes by name and `index`; size: numbers per vertex. info: anything JSON can hold (bones, poses).
 * @returns {ArrayBuffer}
 */
export function encodeSkin({ arrays, info = {} }) {
  const list = {};
  let at = 0;
  for (const [name, { array, size, normalized = false }] of Object.entries(arrays)) {
    list[name] = { type: array.constructor.name, size, normalized, at, length: array.length };
    at += pad(array.byteLength);
  }
  const head = JSON.stringify({ arrays: list, info });
  const bytes = new TextEncoder().encode(head), start = 4 + pad(bytes.length);
  const out = new Uint8Array(start + at).fill(32, 0, start);
  new DataView(out.buffer).setUint32(0, start - 4, true);
  out.set(bytes, 4);
  for (const [name, { array }] of Object.entries(arrays)) out.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), start + list[name].at);
  return out.buffer;
}

/** @param {ArrayBuffer} buffer  @returns {{ arrays: object, info: object }} as given to encodeSkin; throws on a broken file */
export function decodeSkin(buffer) {
  const length = new DataView(buffer).getUint32(0, true), start = 4 + length;
  if (start > buffer.byteLength) throw new Error('skin file: head is cut off');
  const { arrays, info } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const out = {};
  for (const [name, a] of Object.entries(arrays)) {
    const Type = TYPES[a.type];
    if (!Type || start + a.at + a.length * Type.BYTES_PER_ELEMENT > buffer.byteLength) throw new Error(`skin file: ${name} is broken`);
    out[name] = { array: new Type(buffer, start + a.at, a.length), size: a.size, normalized: a.normalized };
  }
  return { arrays: out, info };
}
