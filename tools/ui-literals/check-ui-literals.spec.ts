import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findLiterals, formatHit, scanDir } from './check-ui-literals.ts';

const SCRIPT = resolve(import.meta.dirname, 'check-ui-literals.ts');

function literals(file: string, content: string): string[] {
  return findLiterals(file, content).map((h) => `${h.line}: ${h.literal}`);
}

describe('findLiterals in .scss', () => {
  it('flags a hex colour in a declaration', () => {
    expect(literals('a.scss', ':host {\n  color: #fff;\n}\n')).toEqual(['2: #fff']);
  });

  it('flags rgb, rgba, hsl, hsla and oklch', () => {
    const scss = [
      'a { color: rgb(0, 0, 0); }',
      'b { color: rgba(0 0 0 / 50%); }',
      'c { color: hsl(120 50% 50%); }',
      'd { color: HSLA(120, 50%, 50%, 1); }',
      'e { color: oklch(70% 0.1 200); }',
    ].join('\n');
    expect(literals('a.scss', scss)).toEqual([
      '1: rgb(0, 0, 0)',
      '2: rgba(0 0 0 / 50%)',
      '3: hsl(120 50% 50%)',
      '4: HSLA(120, 50%, 50%, 1)',
      '5: oklch(70% 0.1 200)',
    ]);
  });

  it('flags a hex in a SCSS variable and in a last declaration without a semicolon', () => {
    expect(literals('a.scss', '$c: #1a237e;\na { border: 1px solid #abc }')).toEqual([
      '1: #1a237e',
      '2: #abc',
    ]);
  });

  it('does not flag var(--…) tokens or color-mix over tokens', () => {
    expect(
      literals(
        'a.scss',
        'a {\n  color: var(--color-text);\n  background: color-mix(in oklch, var(--a), var(--b));\n}',
      ),
    ).toEqual([]);
  });

  it('does not flag id selectors that look like hex', () => {
    expect(
      literals('a.scss', '#face { display: block; }\n#add-button {\n  gap: var(--space-2);\n}'),
    ).toEqual([]);
    expect(literals('a.scss', 'a:hover #add, #bead.x { color: var(--c); }')).toEqual([]);
  });

  it('does not flag colours in comments', () => {
    expect(
      literals('a.scss', '// was #1a237e\na {\n  /* rgb(0,0,0) and #fff */\n  color: var(--c);\n}'),
    ).toEqual([]);
  });

  it('flags a colour after a protocol-relative url(), which is not a comment', () => {
    expect(literals('a.scss', '.x {\n  background: url(//cdn.x/y.png) #fff;\n}\n')).toEqual([
      '2: #fff',
    ]);
  });

  it('does not flag @extend of an id selector', () => {
    expect(
      literals('a.scss', '.x {\n  @extend #abcdef;\n  color: var(--color-text);\n}\n'),
    ).toEqual([]);
  });

  it('keeps #{$interpolation} in the current segment', () => {
    expect(literals('a.scss', '.x-#{$name} { color: #000; }')).toEqual(['1: #000']);
  });
});

describe('findLiterals in .html', () => {
  it('does not flag template reference variables', () => {
    expect(
      literals('a.html', '<input #probeId />\n<button (click)="go(probeId.value)">Go</button>'),
    ).toEqual([]);
  });

  it('flags a hex in a style attribute', () => {
    expect(literals('a.html', '<p>\n  <span style="color:#fff">x</span>\n</p>')).toEqual([
      '2: #fff',
    ]);
  });

  it('flags literals in [style…] and [ngStyle] bindings', () => {
    const html = [
      `<p [style.color]="'#fff'"></p>`,
      `<p [style]="'background: rgb(1,2,3)'"></p>`,
      `<p [ngStyle]="{ color: '#abcdef' }"></p>`,
    ].join('\n');
    expect(literals('a.html', html)).toEqual(['1: #fff', '2: rgb(1,2,3)', '3: #abcdef']);
  });

  it('flags literals in a <style> block', () => {
    expect(literals('a.html', '<style>\n  p { color: #abc; }\n</style>\n<p>x</p>')).toEqual([
      '2: #abc',
    ]);
  });

  it('does not flag numeric HTML entities in a style value', () => {
    expect(literals('a.html', '<p style="content: \'&#123;\'">x</p>')).toEqual([]);
  });

  it('ignores colours outside style values and in comments', () => {
    expect(
      literals('a.html', '<p title="#fff">#fff</p>\n<!-- <p style="color:#000"></p> -->'),
    ).toEqual([]);
  });
});

describe('findLiterals in .ts', () => {
  it('flags literals inside a styles array', () => {
    const ts =
      "@Component({\n  selector: 'app-x',\n  styles: ['p { color: #fff }'],\n})\nexport class X {}";
    expect(literals('a.ts', ts)).toEqual(['3: #fff']);
  });

  it('flags literals in a single styles template literal', () => {
    const ts =
      '@Component({\n  styles: `\n    :host {\n      color: rgba(0, 0, 0, 0.5);\n    }\n  `,\n})';
    expect(literals('a.ts', ts)).toEqual(['4: rgba(0, 0, 0, 0.5)']);
  });

  it('does not flag # or colours in ordinary code', () => {
    const ts =
      "const id = '#fff';\nconst css = 'rgb(0,0,0)';\nconst styleUrl = './a.scss';\nclass A { #abc = 1; }";
    expect(literals('a.ts', ts)).toEqual([]);
  });

  it('flags style attributes and bindings in an inline template, not reference variables', () => {
    const ts = [
      '@Component({',
      '  template: `<p #probeId style="color: #f00">Hi</p>',
      `    <span [style.color]="'rgb(1, 2, 3)'"></span>\`,`,
      '})',
    ].join('\n');
    expect(literals('a.ts', ts)).toEqual(['2: #f00', '3: rgb(1, 2, 3)']);
  });

  it('flags style keys in a host object and ignores its other keys', () => {
    const ts = [
      '@Component({',
      '  host: {',
      "    class: 'app-x #fff',",
      "    style: 'color: #0f0',",
      `    '[style.background]': "'hsl(1 2% 3%)'",`,
      "    '(click)': 'go(\"#abc\")',",
      '  },',
      '})',
    ].join('\n');
    expect(literals('a.ts', ts)).toEqual(['4: #0f0', '5: hsl(1 2% 3%)']);
  });

  it('does not flag tokens inside styles', () => {
    expect(literals('a.ts', "@Component({ styles: [':host { color: var(--c); }'] })")).toEqual([]);
  });
});

describe('scanDir and the CLI', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ui-literals-'));
    mkdirSync(join(dir, 'clean'));
    writeFileSync(join(dir, 'clean', 'ok.scss'), 'a { color: var(--c); }\n');
    writeFileSync(join(dir, 'clean', 'ok.html'), '<input #probeId />\n');
    mkdirSync(join(dir, 'dirty', 'home'), { recursive: true });
    writeFileSync(join(dir, 'dirty', 'home', 'home.scss'), ':host {\n  color: #f00;\n}\n');
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('reports hits with file:line', () => {
    const hits = scanDir(join(dir, 'dirty'));
    expect(hits.map(formatHit)).toEqual([
      expect.stringMatching(/dirty\/home\/home\.scss:2: #f00$/),
    ]);
    expect(scanDir(join(dir, 'clean'))).toEqual([]);
  });

  it('exits 0 on a clean dir and 1 with file:line output on a dirty one', () => {
    const run = (target: string) =>
      spawnSync(
        process.execPath,
        ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', SCRIPT, target],
        {
          cwd: dir,
          encoding: 'utf8',
        },
      );
    const clean = run('clean');
    expect(clean.status).toBe(0);

    const dirty = run('dirty');
    expect(dirty.status).toBe(1);
    expect(dirty.stderr).toContain('dirty/home/home.scss:2: #f00');
  });
});
