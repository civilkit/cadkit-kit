// Python's `random.Random(seed)` for an integer seed: the Mersenne Twister (MT19937, Matsumoto and Nishimura 1998) seeded the way CPython
// seeds it (the seed's 32-bit words through init_by_array), with CPython's derivations of random(), getrandbits, randbelow, uniform, randint,
// choice, shuffle, gauss and normalvariate. The same integer seed gives the same numbers as CPython. Other seeds (strings, floats with a
// fraction) are refused by the caller.
const N = 624, M = 397;

export class PyRandom {
  private mt = new Uint32Array(N);
  private mti = N + 1;
  private gaussNext: number | null = null;
  constructor(seed: number) { this.seed(seed); }

  seed(n: number): void {
    let a = Math.abs(Math.trunc(n));
    const key: number[] = [];
    if (a === 0) key.push(0);
    while (a > 0) { key.push(a % 4294967296); a = Math.floor(a / 4294967296); }
    this.initByArray(key);
    this.gaussNext = null;
  }

  private initGenrand(s: number): void {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < N; i++) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      // 1812433253 * p + i, in 32 bits
      mt[i] = (((((p & 0xffff0000) >>> 16) * 1812433253) << 16) + (p & 0x0000ffff) * 1812433253 + i) >>> 0;
    }
    this.mti = N;
  }

  private initByArray(key: number[]): void {
    const mt = this.mt;
    this.initGenrand(19650218);
    let i = 1, j = 0;
    for (let k = Math.max(N, key.length); k > 0; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ (((((p & 0xffff0000) >>> 16) * 1664525) << 16) + (p & 0x0000ffff) * 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (let k = N - 1; k > 0; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ (((((p & 0xffff0000) >>> 16) * 1566083941) << 16) + (p & 0x0000ffff) * 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    mt[0] = 0x80000000;
  }

  /** the next 32-bit word */
  int32(): number {
    const mt = this.mt;
    if (this.mti >= N) {
      let k = 0;
      const mag = (y: number): number => (y & 1 ? 0x9908b0df : 0);
      for (; k < N - M; k++) { const y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff); mt[k] = (mt[k + M] ^ (y >>> 1) ^ mag(y)) >>> 0; }
      for (; k < N - 1; k++) { const y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff); mt[k] = (mt[k + (M - N)] ^ (y >>> 1) ^ mag(y)) >>> 0; }
      const y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff);
      mt[N - 1] = (mt[M - 1] ^ (y >>> 1) ^ mag(y)) >>> 0;
      this.mti = 0;
    }
    let y = mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  /** a float in [0, 1) with 53 random bits */
  random(): number {
    const a = this.int32() >>> 5, b = this.int32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  /** k random bits (k up to 53), as CPython composes them: 32-bit words from the least significant up, the last one shifted */
  getrandbits(k: number): number {
    if (k <= 0) return 0;
    let out = 0, mul = 1;
    for (let left = k; left > 0; left -= 32) {
      let r = this.int32();
      if (left < 32) r >>>= 32 - left;
      out += r * mul;
      mul *= 4294967296;
    }
    return out;
  }

  /** an integer in [0, n) */
  randbelow(n: number): number {
    if (n <= 0) return 0;
    const k = Math.floor(Math.log2(n)) + 1;   // n.bit_length()
    let r = this.getrandbits(k);
    while (r >= n) r = this.getrandbits(k);
    return r;
  }

  randrange(start: number, stop?: number, step = 1): number {
    if (stop === undefined) return this.randbelow(start);
    const width = stop - start;
    if (step === 1) return start + this.randbelow(width);
    const n = step > 0 ? Math.floor((width + step - 1) / step) : Math.floor((width + step + 1) / step);
    return start + step * this.randbelow(n);
  }

  randint(a: number, b: number): number { return this.randrange(a, b + 1); }
  uniform(a: number, b: number): number { return a + (b - a) * this.random(); }
  choice<T>(seq: T[]): T { return seq[this.randbelow(seq.length)]; }
  shuffle<T>(x: T[]): void { for (let i = x.length - 1; i > 0; i--) { const j = this.randbelow(i + 1); [x[i], x[j]] = [x[j], x[i]]; } }

  gauss(mu: number, sigma: number): number {
    let z = this.gaussNext;
    this.gaussNext = null;
    if (z === null) {
      const x2pi = this.random() * 2 * Math.PI, g2rad = Math.sqrt(-2 * Math.log(1 - this.random()));
      z = Math.cos(x2pi) * g2rad;
      this.gaussNext = Math.sin(x2pi) * g2rad;
    }
    return mu + z * sigma;
  }

  normalvariate(mu: number, sigma: number): number {
    const NV = (4 * Math.exp(-0.5)) / Math.sqrt(2);
    let z: number;
    for (;;) {
      const u1 = this.random(), u2 = 1 - this.random();
      z = (NV * (u1 - 0.5)) / u2;
      if ((z * z) / 4 <= -Math.log(u2)) break;
    }
    return mu + z * sigma;
  }
}
