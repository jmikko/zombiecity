import { bytesToBase64, base64ToBytes } from './base64';

/**
 * Run-length + varint codec for typed arrays (chunk storage in saves and for
 * unloaded chunks). Chunks are mostly runs of identical values (empty air,
 * grass, the same floor id), so this shrinks a 16 KB array to tens of bytes.
 * Format: repeated [varint runLength, varint value], then base64.
 */

type NumericArray = Uint8Array | Uint16Array | Uint32Array;

class ByteWriter {
  buf = new Uint8Array(256);
  len = 0;

  varint(v: number): void {
    let n = v >>> 0;
    while (n >= 0x80) {
      this.byte((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    this.byte(n);
  }

  private byte(b: number): void {
    if (this.len === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.len++] = b;
  }
}

export function encodeRle(arr: NumericArray): string {
  const w = new ByteWriter();
  let i = 0;
  while (i < arr.length) {
    const v = arr[i] as number;
    let j = i + 1;
    while (j < arr.length && arr[j] === v) j++;
    w.varint(j - i);
    w.varint(v);
    i = j;
  }
  return bytesToBase64(w.buf.subarray(0, w.len));
}

export function decodeRle<T extends NumericArray>(text: string, ctor: { new (length: number): T }, length: number): T {
  const bytes = base64ToBytes(text);
  const out = new ctor(length);
  let p = 0;
  let o = 0;
  const read = (): number => {
    let shift = 0;
    let v = 0;
    for (;;) {
      const b = bytes[p++] as number;
      v += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) return v;
      shift += 7;
    }
  };
  while (p < bytes.length && o < length) {
    const run = read();
    const value = read();
    out.fill(value as never, o, Math.min(length, o + run));
    o += run;
  }
  return out;
}
