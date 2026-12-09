const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');

test('README uses the package name and documents local testing', () => {
  const { name } = require('../package.json');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.equal(readme.split(/\r?\n/, 1)[0], '# ' + name);
  assert.match(readme, /\bnpm(?:\.cmd)? test\b/);
  assert.ok(readme.includes('[AGENTS.md](AGENTS.md)'));
});

test('starter README and AGENTS have valid local Markdown links', () => {
  for (const file of ['README.md', 'AGENTS.md']) {
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, destination] of content.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(?:[a-z]+:|#)/i.test(destination)) continue;
      const relative = destination.split('#')[0];
      assert.ok(fs.existsSync(path.resolve(root, relative)), file + ' links to missing ' + relative);
    }
  }
});
