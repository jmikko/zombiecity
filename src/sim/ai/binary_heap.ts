/** Min-heap of (id, priority) pairs backed by parallel arrays. */
export class BinaryHeap {
  private ids: number[] = [];
  private pri: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, priority: number): void {
    const ids = this.ids;
    const pri = this.pri;
    let i = ids.length;
    ids.push(id);
    pri.push(priority);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((pri[parent] as number) <= priority) break;
      ids[i] = ids[parent] as number;
      pri[i] = pri[parent] as number;
      i = parent;
    }
    ids[i] = id;
    pri[i] = priority;
  }

  pop(): number {
    const ids = this.ids;
    const pri = this.pri;
    const top = ids[0] as number;
    const lastId = ids.pop() as number;
    const lastPri = pri.pop() as number;
    const n = ids.length;
    if (n === 0) return top;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= n) break;
      const r = l + 1;
      const c = r < n && (pri[r] as number) < (pri[l] as number) ? r : l;
      if ((pri[c] as number) >= lastPri) break;
      ids[i] = ids[c] as number;
      pri[i] = pri[c] as number;
      i = c;
    }
    ids[i] = lastId;
    pri[i] = lastPri;
    return top;
  }
}
