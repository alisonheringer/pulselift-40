// Minimal ambient declarations for Node 24 ESM scripts (zero extra devDependencies)
declare var process: {
  argv: string[];
  env: Record<string, string | undefined>;
  execPath: string;
  cwd(): string;
  exit(code?: number): never;
};

declare var Buffer: {
  from(data: string | Uint8Array | ArrayLike<number>, encoding?: string): Uint8Array & { toString(enc?: string): string };
  byteLength(data: string | Uint8Array, encoding?: string): number;
};

declare module 'node:fs' {
  const fs: {
    existsSync(p: string): boolean;
    readFileSync(p: string, enc?: string | { encoding?: string }): any;
    writeFileSync(p: string, data: string | Uint8Array, enc?: string): void;
    mkdirSync(p: string, opts?: { recursive?: boolean }): void;
    mkdtempSync(prefix: string): string;
    rmSync(p: string, opts?: { recursive?: boolean; force?: boolean }): void;
    createReadStream(p: string): any;
    copyFileSync(src: string, dest: string): void;
    readdirSync(p: string, opts?: { withFileTypes?: boolean }): any[];
    statSync(p: string): { size: number; isDirectory(): boolean; isFile(): boolean; mtimeMs: number };
  };
  export default fs;
}
declare module 'fs' {
  export { default } from 'node:fs';
}

declare module 'node:assert/strict' {
  const assert: {
    (value: unknown, message?: string | Error): asserts value;
    ok(value: unknown, message?: string | Error): asserts value;
    equal(actual: unknown, expected: unknown, message?: string | Error): void;
    notEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    deepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    notDeepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    strictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    notStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    match(value: string, regExp: RegExp, message?: string | Error): void;
    doesNotMatch(value: string, regExp: RegExp, message?: string | Error): void;
    throws(fn: () => any, error?: any, message?: string | Error): void;
    doesNotThrow(fn: () => any, error?: any, message?: string | Error): void;
    rejects(asyncFn: (() => Promise<any>) | Promise<any>, error?: any, message?: string | Error): Promise<void>;
    doesNotReject(asyncFn: (() => Promise<any>) | Promise<any>, error?: any, message?: string | Error): Promise<void>;
    fail(message?: string | Error): never;
  };
  export default assert;
}

declare module 'node:http' {
  const http: {
    createServer(listener: (req: any, res: any) => void): {
      listen(port: number, host?: string, cb?: () => void): any;
      close(cb?: () => void): any;
      address(): any;
      on(event: string, cb: (...args: any[]) => void): any;
    };
  };
  export default http;
}

declare module 'node:net' {
  const net: {
    createServer(): {
      listen(port: number, host?: string, cb?: () => void): any;
      close(cb?: () => void): any;
      address(): any;
      on(event: string, cb: (...args: any[]) => void): any;
    };
  };
  export default net;
}

declare module 'node:os' {
  const os: {
    tmpdir(): string;
    platform(): string;
  };
  export default os;
}

declare module 'node:path' {
  const path: {
    join(...paths: string[]): string;
    resolve(...paths: string[]): string;
    dirname(p: string): string;
    basename(p: string, ext?: string): string;
    extname(p: string): string;
    relative(from: string, to: string): string;
    sep: string;
  };
  export default path;
}
declare module 'path' {
  export { default } from 'node:path';
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
  export function pathToFileURL(p: string): URL;
}
declare module 'url' {
  export { fileURLToPath, pathToFileURL } from 'node:url';
}

declare module 'node:crypto' {
  const crypto: {
    createHash(alg: string): {
      update(data: string | Uint8Array, enc?: string): any;
      digest(enc?: string): string;
    };
  };
  export default crypto;
}

declare module 'node:vm' {
  const vm: {
    createContext(obj?: Record<string, any>): any;
    runInContext(code: string, ctx: any, opts?: any): any;
    runInNewContext(code: string, ctx?: Record<string, any>, opts?: any): any;
  };
  export default vm;
}

declare module 'node:child_process' {
  export function spawn(
    command: string,
    args?: string[],
    options?: Record<string, any>
  ): {
    pid?: number;
    stdout?: { on(ev: string, cb: (chunk: any) => void): void };
    stderr?: { on(ev: string, cb: (chunk: any) => void): void };
    on(ev: string, cb: (...args: any[]) => void): void;
    kill(signal?: string): boolean;
  };
  export function spawnSync(
    command: string,
    args?: string[],
    options?: Record<string, any>
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
}
