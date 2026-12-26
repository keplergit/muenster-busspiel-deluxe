import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the voice of the device is never used', () => {
  const root = new URL('../', import.meta.url);
  const files = ['index.html', ...fs.readdirSync(new URL('src/', root)).map((f) => `src/${f}`)];
  assert.ok(files.length > 30);
  for (const f of files) {
    assert.doesNotMatch(fs.readFileSync(new URL(f, root), 'utf8'), /speech\s*synthesis|SpeechSynthesisUtterance|webkitSpeech|germanVoice/i, f);
  }
});
