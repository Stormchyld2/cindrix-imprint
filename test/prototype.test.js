import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';

test('prototype manifest references existing files inside its root', () => {
  const root = realpathSync('prototype');
  const book = JSON.parse(readFileSync(resolve(root, 'book.json'), 'utf8'));
  assert.equal(book.schemaVersion, 1);
  assert.ok(book.title && book.sections.length >= 3);
  for (const path of [book.css, ...book.sections.map(s => s.path)]) {
    const file = realpathSync(resolve(root, path));
    const rel = relative(root, file);
    assert.ok(!isAbsolute(path) && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\'));
    assert.ok(statSync(file).isFile());
  }
});
