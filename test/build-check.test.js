// Catches the mistakes that would otherwise only show up when Render runs `npm run build`:
// missing files, missing exports, missing text keys, links to pages that do not exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRINGS } from '../lib/i18n.js';
import { DASH, TOOLS, BOS, NAV, ADS } from '../lib/data.js';
import { toPath, toolHref } from '../lib/paths.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === 'design' || name === 'test') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}
const files = walk(root);
const read = (f) => readFileSync(f, 'utf8');

function resolveImport(from, spec) {
  const base = spec.startsWith('@/') ? join(root, spec.slice(2)) : resolve(dirname(from), spec);
  for (const cand of [base, base + '.js', base + '.mjs', join(base, 'index.js')]) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  return null;
}

function exportsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) m[1].split(',').forEach((x) => names.add(x.trim().split(/\s+as\s+/).pop()));
  if (/export\s+default/.test(src)) names.add('default');
  return names;
}

test('every import points at a real file and a real export', () => {
  const problems = [];
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/import\s+([^;]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
      const [, what, spec] = m;
      if (!spec.startsWith('.') && !spec.startsWith('@/')) continue;
      const target = resolveImport(f, spec);
      if (!target) { problems.push(`${f}: cannot find ${spec}`); continue; }
      const ex = exportsOf(read(target));
      const named = what.match(/\{([^}]*)\}/);
      if (named) {
        for (const n of named[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
          if (!ex.has(n)) problems.push(`${f}: ${spec} has no export ${n}`);
        }
      }
      if (/^[A-Za-z_$][\w$]*\s*(,|$)/.test(what.trim()) && !ex.has('default')) problems.push(`${f}: ${spec} has no default export`);
    }
  }
  assert.deepEqual(problems, []);
});

test('every package that is imported is listed in package.json', () => {
  const have = new Set([...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies || {})]);
  const missing = new Set();
  for (const f of files) {
    for (const m of read(f).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (spec.startsWith('.') || spec.startsWith('@/') || spec.startsWith('node:')) continue;
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (!have.has(name)) missing.add(`${name} (in ${f.replace(root, '')})`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('every text key used by t("...") exists in English and Bangla', () => {
  const bad = new Set();
  for (const f of files) {
    for (const m of read(f).matchAll(/\bt\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) {
      const v = STRINGS[m[1]];
      if (!v || !v[0] || !v[1]) bad.add(m[1]);
    }
    for (const m of read(f).matchAll(/\bt\(\s*`([a-z_]+)\$\{/g)) {
      // template keys such as t(`m_${mode}`) are checked by prefix below
      if (!Object.keys(STRINGS).some((k) => k.startsWith(m[1]))) bad.add(m[1] + '*');
    }
  }
  assert.deepEqual([...bad], []);
});

test('every text entry has both languages', () => {
  const bad = Object.entries(STRINGS).filter(([, v]) => !Array.isArray(v) || v.length !== 2 || !v[0] || !v[1]).map(([k]) => k);
  assert.deepEqual(bad, []);
});

test('the dynamic text keys used by the video studio exist', () => {
  for (const m of ['topic', 'script', 'voice', 'edit', 'shorts']) {
    assert.ok(STRINGS[`m_${m}`], `m_${m}`);
    assert.ok(STRINGS[`md_${m}`], `md_${m}`);
  }
  for (const k of ['all', 'free', 'vip']) assert.ok(STRINGS[`f_${k}`], `f_${k}`);
  for (const k of ['users', 'ads', 'sections']) assert.ok(STRINGS[`tab_${k}`], `tab_${k}`);
});

function pagePaths() {
  const found = new Set();
  (function scan(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) scan(p);
      else if (name === 'page.js') {
        const route = dirname(p).slice(join(root, 'app').length).replace(/\\/g, '/') || '/';
        found.add(route);
      }
    }
  })(join(root, 'app'));
  return found;
}

function matches(pages, path) {
  if (pages.has(path)) return true;
  const parts = path.split('/');
  return [...pages].some((p) => {
    const pp = p.split('/');
    return pp.length === parts.length && pp.every((seg, i) => (seg.startsWith('[') ? parts[i] : seg === parts[i]));
  });
}

test('every icon tile, tool, module and menu link opens a page that exists', () => {
  const pages = pagePaths();
  const paths = [
    ...DASH.map((x) => toPath(x.h)),
    ...TOOLS.map((x) => toolHref(x)),
    ...BOS.map((x) => `/business-os/${x.id}`),
    ...NAV.map((x) => toPath(x[0])),
    '/login', '/video-studio', '/preferences', '/admin',
  ];
  const missing = [...new Set(paths)].filter((p) => !matches(pages, p));
  assert.deepEqual(missing, []);
});

test('every ad placement used in a page is a defined placement', () => {
  const ids = new Set(ADS.map((a) => a.id));
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/<AdSlot\s+slot="([^"]+)"/g)) used.add(m[1]);
  assert.deepEqual([...used].filter((u) => !ids.has(u)), []);
  assert.deepEqual([...ids].filter((i) => !used.has(i)), [], 'a reserved placement is not placed on any page');
});

test('no secret value is written into the code', () => {
  const patterns = [/AIza[0-9A-Za-z_-]{30,}/, /-----BEGIN (RSA )?PRIVATE KEY-----/, /"private_key"\s*:/];
  for (const f of files) {
    const src = read(f);
    for (const p of patterns) assert.ok(!p.test(src), `${f} looks like it contains a secret`);
  }
});

test('secret environment variables are only read on the server', () => {
  const secret = /process\.env\.(FIREBASE_SERVICE_ACCOUNT_JSON|GEMINI_API_KEY|ADMIN_SETUP_KEY)/;
  for (const f of files) {
    const src = read(f);
    if (!secret.test(src)) continue;
    const rel = f.replace(root, '').replace(/\\/g, '/');
    assert.ok(rel.startsWith('/app/api/') || rel.startsWith('/lib/') || rel.startsWith('/scripts/'), `${rel} reads a secret`);
    assert.ok(!/^\s*['"]use client['"]/.test(src), `${rel} is a client file but reads a secret`);
  }
});

test('.gitignore blocks secret files', () => {
  const g = read(join(root, '.gitignore'));
  for (const needle of ['.env', '.env.local', 'node_modules', '.next', 'serviceAccount']) assert.ok(g.includes(needle), needle);
});

test('render.yaml lists every environment variable the code reads', () => {
  const yaml = read(join(root, 'render.yaml'));
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/process\.env\.([A-Z0-9_]+)/g)) used.add(m[1]);
  used.delete('NODE_ENV');
  used.delete('PORT');
  const missing = [...used].filter((k) => !yaml.includes(`key: ${k}`));
  assert.deepEqual(missing, []);
  const example = read(join(root, '.env.example'));
  assert.deepEqual([...used].filter((k) => !example.includes(`${k}=`)), []);
});
