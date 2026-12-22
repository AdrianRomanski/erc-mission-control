// Fails when a literal colour lands in an app component instead of a token.
//
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tools/ui-literals/check-ui-literals.ts <dir>
//
// Prints `file:line: literal` for every hit and exits 1 if there is any.
// What counts as a literal: `#hex`, `rgb[a](`, `hsl[a](`, `oklch(`.
// Where it looks:
//   - `.scss`: declaration values only (not selectors such as `#add-button {`),
//     with `//` and `/* */` comments ignored;
//   - `.html`: `<style>` blocks (SCSS rules) and `style="…"`, `[style]` / `[style.x]` /
//     `[attr.style]` and `[ngStyle]` values, so template reference variables (`#probeId`) pass;
//   - `.ts` (specs included): string literals inside a `styles:` property, an inline
//     `template:` (with the `.html` rules) and the style keys of a `host:` object.
// Tokens live in apps/erc-mission-control/src/styles.scss, outside the scanned dir.
//
// Runs on Node's built-in type stripping: erasable TypeScript only.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Hit {
  file: string;
  line: number;
  literal: string;
}

interface RawHit {
  offset: number;
  literal: string;
}

// `(?<!&)` skips HTML numeric entities such as `&#123;`.
const HEX = /(?<!&)#[0-9a-fA-F]{3,8}(?![\w-])/g;
const COLOR_FN = /(?<![\w-])(?:rgba?|hsla?|oklch)\([^()]*\)?/gi;

/**
 * Replaces `//` and `/* *\/` comments with spaces, keeping offsets and newlines. A `//` right
 * after `:` or `(` is a URL (`url(//cdn/x.png)`, `http://`), not a comment.
 */
function blankCssComments(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(
      /(^|[^:(\\])\/\/[^\n]*/g,
      (m, lead: string) => lead + ' '.repeat(m.length - lead.length),
    );
}

function colourLiterals(text: string, base: number): RawHit[] {
  const hits: RawHit[] = [];
  for (const re of [HEX, COLOR_FN]) {
    for (const m of text.matchAll(re)) {
      hits.push({ offset: base + (m.index ?? 0), literal: m[0] });
    }
  }
  return hits;
}

/** Literal colours in SCSS declaration values; selectors (segments closed by `{`) are skipped. */
function scanCss(css: string, base = 0): RawHit[] {
  const text = blankCssComments(css);
  const hits: RawHit[] = [];
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (ch === '#' && text[i + 1] === '{') {
      // `#{$interpolation}`: part of the current segment, not a block boundary.
      const close = text.indexOf('}', i);
      i = close === -1 ? text.length : close;
      continue;
    }
    if (ch === '{' || ch === '}' || ch === ';' || ch === undefined) {
      const segment = text.slice(start, i);
      // `@extend #id;` names a selector, not a colour.
      if (ch !== '{' && !/^\s*@extend\b/.test(segment)) {
        hits.push(...colourLiterals(segment, base + start));
      }
      start = i + 1;
    }
  }
  return hits;
}

const STYLE_ATTR =
  /(?<![\w.-])(style|\[style(?:\.[\w-]+){0,2}\]|\[attr\.style\]|\[ngStyle\])\s*=\s*("[^"]*"|'[^']*')/gi;

/** Literal colours inside inline style attributes, style bindings and `<style>` blocks. */
function scanHtml(html: string, base = 0): RawHit[] {
  const text = html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  const hits: RawHit[] = [];
  for (const m of text.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style>/gi)) {
    hits.push(...scanCss(m[2], base + (m.index ?? 0) + m[1].length));
  }
  for (const m of text.matchAll(STYLE_ATTR)) {
    const valueOffset = base + (m.index ?? 0) + m[0].length - m[2].length + 1;
    hits.push(...colourLiterals(m[2].slice(1, -1), valueOffset));
  }
  return hits;
}

/** Index just past the string literal opening at `start`. */
function stringEnd(src: string, start: number): number {
  const quote = src[start];
  for (let i = start + 1; i < src.length; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === quote) return i + 1;
  }
  return src.length;
}

const QUOTES = new Set(["'", '"', '`']);

/** The string literal right after `from` (whitespace skipped), or undefined if none starts there. */
function stringAt(src: string, from: number): { start: number; end: number } | undefined {
  let i = from;
  while (/\s/.test(src[i] ?? '')) i++;
  return QUOTES.has(src[i]) ? { start: i, end: stringEnd(src, i) } : undefined;
}

/** Index just past the `}` that closes the `{` at `open`, skipping string literals. */
function objectEnd(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (QUOTES.has(src[i])) i = stringEnd(src, i) - 1;
    else if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return i + 1;
  }
  return src.length;
}

const HOST_STYLE_KEY =
  /(['"]?)(style|\[style(?:\.[\w-]+){0,2}\]|\[attr\.style\]|\[ngStyle\])\1\s*:/g;

/**
 * Literal colours in a component's `.ts`: every string of a `styles:` property, an inline
 * `template:` scanned with the `.html` rules, and the style keys of a `host:` object.
 */
function scanTs(src: string): RawHit[] {
  const hits: RawHit[] = [...scanStyles(src)];
  for (const m of src.matchAll(/(?<![\w$.])template\s*:/g)) {
    const str = stringAt(src, (m.index ?? 0) + m[0].length);
    if (str) hits.push(...scanHtml(src.slice(str.start + 1, str.end - 1), str.start + 1));
  }
  for (const m of src.matchAll(/(?<![\w$.])host\s*:\s*\{/g)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const body = src.slice(open, objectEnd(src, open));
    for (const k of body.matchAll(HOST_STYLE_KEY)) {
      const str = stringAt(body, (k.index ?? 0) + k[0].length);
      if (str) {
        const value = body.slice(str.start + 1, str.end - 1);
        hits.push(...colourLiterals(value, open + str.start + 1));
      }
    }
  }
  return hits;
}

/** Literal colours in the string literals of every `styles:` property. */
function scanStyles(src: string): RawHit[] {
  const hits: RawHit[] = [];
  for (const m of src.matchAll(/(?<![\w$.])styles\s*:\s*/g)) {
    let i = (m.index ?? 0) + m[0].length;
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        const end = stringEnd(src, i);
        hits.push(...scanCss(src.slice(i + 1, end - 1), i + 1));
        i = end;
        if (depth === 0) break;
        continue;
      }
      if (ch === '[') depth++;
      else if (ch === ']') depth--;
      else if (depth === 0 && !/\s/.test(ch)) break;
      i++;
      if (depth === 0) break;
    }
  }
  return hits;
}

function lineOf(content: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (content[i] === '\n') line++;
  return line;
}

/** Literal colours in one file; the extension picks the scanning rules. */
export function findLiterals(file: string, content: string): Hit[] {
  const ext = extname(file);
  const raw =
    ext === '.scss'
      ? scanCss(content)
      : ext === '.html'
        ? scanHtml(content)
        : ext === '.ts'
          ? scanTs(content)
          : [];
  return raw
    .sort((a, b) => a.offset - b.offset)
    .map((h) => ({ file, line: lineOf(content, h.offset), literal: h.literal }));
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && ['.scss', '.html', '.ts'].includes(extname(e.name)))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/** Scans every `.scss`, `.html` and `.ts` file under `dir`; paths are reported relative to cwd. */
export function scanDir(dir: string): Hit[] {
  return listFiles(dir).flatMap((path) =>
    findLiterals(relative(process.cwd(), path), readFileSync(path, 'utf8')),
  );
}

export function formatHit(hit: Hit): string {
  return `${hit.file}:${hit.line}: ${hit.literal}`;
}

function main(argv: readonly string[]): number {
  const [dir] = argv;
  if (!dir || argv.length !== 1) {
    console.error('Usage: check-ui-literals.ts <dir>');
    return 2;
  }
  const hits = scanDir(resolve(dir));
  for (const hit of hits) console.error(formatHit(hit));
  if (hits.length > 0) {
    console.error(
      `\n${hits.length} literal colour(s). Use a token from apps/erc-mission-control/src/styles.scss instead.`,
    );
    return 1;
  }
  console.log(`No literal colours in ${dir}.`);
  return 0;
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(resolve(entryPoint)).href) {
  process.exitCode = main(process.argv.slice(2));
}
