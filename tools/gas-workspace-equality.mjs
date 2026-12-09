#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const arg = (name, fallback = '') => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const candidateArg = arg('--candidate');
const gasArg = arg('--gas');
const output = arg('--output');
if (!candidateArg || !gasArg) throw new Error('usage: --candidate <repo> --gas <clasp-workspace> [--output file]');
const candidate = path.resolve(candidateArg);
const gas = path.resolve(gasArg);

const ignored = new Set(['.git', '.agents', '.github', 'node_modules', 'assets', 'tools']);
function walk(root, kind) {
  const out = [];
  function rec(dir, rel = '') {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory() && ignored.has(ent.name)) continue;
      const abs = path.join(dir, ent.name);
      const r = rel ? path.posix.join(rel, ent.name) : ent.name;
      if (ent.isDirectory()) rec(abs, r);
      else {
        const ext = path.extname(ent.name).toLowerCase();
        if (kind === 'candidate' && (ext === '.gs' || ext === '.js' || ext === '.html')) out.push({ abs, rel: r });
        if (kind === 'gas' && (ext === '.js' || ext === '.gs' || ext === '.html')) out.push({ abs, rel: r });
      }
    }
  }
  rec(root);
  return out;
}
const normalize = buffer => {
  let s = buffer.toString('utf8');
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
};
const sha = value => crypto.createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
const logical = (rel, kind) => {
  const p = rel.replace(/\\/g, '/');
  // [UPDATE] Both candidate and GAS runtime roots accept .js server sources.
  if (p.toLowerCase().endsWith('.js')) return p.slice(0, -3) + '.gs';
  return p;
};
const byteSort = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function manifest(root, kind) {
  const map = new Map();
  const errors = [];
  for (const f of walk(root, kind)) {
    const name = logical(f.rel, kind);
    if (map.has(name)) { errors.push('duplicate logical runtime file: ' + name); continue; }
    try { map.set(name, { hash: sha(normalize(fs.readFileSync(f.abs))), source: f.rel }); }
    catch (e) { errors.push(f.rel + ': ' + e.message); }
  }
  const names = [...map.keys()].sort(byteSort);
  const aggregate = sha(names.map(n => n + '\0' + map.get(n).hash + '\n').join(''));
  return { map, names, aggregate, errors };
}
const c = manifest(candidate, 'candidate');
const g = manifest(gas, 'gas');
const cset = new Set(c.names);
const gset = new Set(g.names);
const missing = c.names.filter(n => !gset.has(n));
const extra = g.names.filter(n => !cset.has(n));
const mismatch = c.names.filter(n => gset.has(n) && c.map.get(n).hash !== g.map.get(n).hash);
const errors = [...c.errors, ...g.errors];
const result = {
  CANDIDATE_COUNT: c.names.length,
  GAS_COUNT: g.names.length,
  MISSING: missing,
  EXTRA: extra,
  MISMATCH: mismatch,
  ERROR_COUNT: errors.length,
  ERRORS: errors,
  CANDIDATE_AGGREGATE_SHA256: c.aggregate,
  GAS_AGGREGATE_SHA256: g.aggregate,
  AGGREGATE_EQUAL: c.aggregate === g.aggregate,
  RESULT: errors.length === 0 && missing.length === 0 && extra.length === 0 && mismatch.length === 0 ? 'PASS' : 'FAIL'
};
if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(result, null, 2));
process.exit(result.RESULT === 'PASS' ? 0 : 1);
