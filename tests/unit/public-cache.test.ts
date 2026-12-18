import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { cached, publicDataChanged, publicCacheSize, TTL_MS, MAX_ENTRIES } from '@/lib/public-cache';

/* The memory the public pages read through (src/lib/public-cache.ts), and the guard that every save of something the
   public sees forgets it. */

const counter = <T>(value: T) => {
  const load = vi.fn(async () => value);
  return load;
};

describe('public cache', () => {
  beforeEach(() => { publicDataChanged(); delete process.env.PUBLIC_CACHE; });
  afterEach(() => { vi.useRealTimers(); delete process.env.PUBLIC_CACHE; });

  it('asks once and answers again from memory', async () => {
    const load = counter(['a']);
    expect(await cached('k', load)).toEqual(['a']);
    expect(await cached('k', load)).toEqual(['a']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares one question asked twice at the same time', async () => {
    let release!: (v: string) => void;
    const load = vi.fn(() => new Promise<string>((r) => { release = r; }));
    const a = cached('k', load);
    const b = cached('k', load);
    release('x');
    expect(await Promise.all([a, b])).toEqual(['x', 'x']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('asks again once the answer is older than the expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));
    const load = counter(1);
    await cached('k', load);
    vi.setSystemTime(Date.now() + TTL_MS - 1000);
    await cached('k', load);
    expect(load).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2000);
    await cached('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets everything when the public data changes', async () => {
    const load = counter('old');
    await cached('a', load);
    await cached('b', load);
    expect(publicCacheSize()).toBe(2);
    publicDataChanged();
    expect(publicCacheSize()).toBe(0);
    await cached('a', load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('does not keep an answer that was on its way when the data changed', async () => {
    let release!: (v: string) => void;
    const slow = vi.fn(() => new Promise<string>((r) => { release = r; }));
    const before = cached('k', slow);
    publicDataChanged(); // an admin save lands while the old answer is still being read
    release('old');
    expect(await before).toBe('old'); // the page already asking gets it ...
    const fresh = counter('new');
    expect(await cached('k', fresh)).toBe('new'); // ... the next one reads again
  });

  it('does not keep a failure', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('database down')).mockResolvedValueOnce('ok');
    await expect(cached('k', load)).rejects.toThrow('database down');
    await Promise.resolve();
    expect(await cached('k', load)).toBe('ok');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not keep an empty answer (a mistyped address)', async () => {
    const load = counter(null);
    await cached('page:wp-login', load);
    await Promise.resolve();
    expect(publicCacheSize()).toBe(0);
    await cached('page:wp-login', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('holds at most MAX_ENTRIES and drops the one used least recently', async () => {
    for (let i = 0; i < MAX_ENTRIES; i++) await cached(`k${i}`, counter(i));
    await cached('k0', counter(-1)); // k0 used again: k1 is now the oldest
    await cached('new', counter('n'));
    expect(publicCacheSize()).toBe(MAX_ENTRIES);
    const k0 = counter(-2);
    expect(await cached('k0', k0)).toBe(0);
    expect(k0).not.toHaveBeenCalled();
    const k1 = counter('again');
    expect(await cached('k1', k1)).toBe('again');
    expect(k1).toHaveBeenCalledTimes(1);
  });

  it('PUBLIC_CACHE=off asks every time and keeps nothing', async () => {
    process.env.PUBLIC_CACHE = 'off';
    const load = counter(1);
    await cached('k', load);
    await cached('k', load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(publicCacheSize()).toBe(0);
  });
});

describe('every save of public data forgets the kept answers', () => {
  const root = path.resolve(__dirname, '../..');
  const src = path.join(root, 'src');
  // the tables the public reads come from (src/lib/data.ts)
  const data = readFileSync(path.join(src, 'lib/data.ts'), 'utf8');
  const publicTables = [...new Set([...data.matchAll(/\.from\(s\.(\w+)\)/g)].map((m) => m[1]))];
  // these run when the database opens, before the first page is served
  const atStart = ['lib/db/seed.ts', 'lib/db/text-update.ts'].map((f) => path.join(src, f));

  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
  const write = new RegExp(`\\.(insert|update|delete)\\((?:s|schema)\\.(${publicTables.join('|')})\\)`);

  it('finds the public tables', () => {
    expect(publicTables).toEqual(expect.arrayContaining(['products', 'categories', 'pages', 'settings', 'translations']));
  });

  it('every function that writes one calls publicDataChanged()', () => {
    const missing: string[] = [];
    let writers = 0;
    for (const file of files(src)) {
      if (atStart.includes(file)) continue;
      const text = readFileSync(file, 'utf8');
      if (!write.test(text)) continue;
      // one piece per function, from each function's first line to the next one's
      const pieces = text.split(/\n(?=(?:export )?(?:async )?function |(?:export )?const \w+ = async)/);
      for (const piece of pieces) {
        if (!write.test(piece)) continue;
        writers++;
        if (!piece.includes('publicDataChanged()')) missing.push(`${path.relative(root, file)}: ${piece.split('\n')[0].slice(0, 80)}`);
      }
    }
    expect(missing).toEqual([]);
    expect(writers).toBeGreaterThanOrEqual(20); // the admin's catalogue, content, translation and settings saves
  });
});
