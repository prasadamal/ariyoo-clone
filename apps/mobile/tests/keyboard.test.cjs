const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = [...walk(path.join(root, 'app')), ...walk(path.join(root, 'src'))].filter(f => f.endsWith('.tsx'));
const read = f => fs.readFileSync(f, 'utf8');
const helper = path.join(root, 'src', 'design', 'Keyboard.tsx');
const show = f => path.relative(root, f);

test('every screen with a text box makes room for the keyboard', () => {
  const typing = files.filter(f => /<TextInput\b/.test(read(f)));
  assert.ok(typing.length >= 6, 'found the text boxes');
  for (const file of typing) {
    assert.match(read(file), /<(KeyboardRoom|FormScroll)\b/, `${show(file)}: put the page in KeyboardRoom or FormScroll (src/design/Keyboard.tsx)`);
  }
});

test('nothing uses KeyboardAvoidingView directly: without a behaviour it does nothing on Android', () => {
  const direct = files.filter(f => f !== helper && /\bKeyboardAvoidingView\b/.test(read(f)));
  assert.deepEqual(direct.map(show), []);
  assert.match(read(helper), /<KeyboardAvoidingView behavior="padding"/);
});

test('a dialog with a text box is a FormDialog, which moves above the keyboard and scrolls', () => {
  for (const file of files.filter(f => f !== helper)) {
    for (const [dialog] of read(file).matchAll(/<Dialog\b[\s\S]*?<\/Dialog>/g)) {
      assert.doesNotMatch(dialog, /<TextInput\b/, `${show(file)}: use FormDialog (src/design/Keyboard.tsx)`);
    }
  }
});

test('every screen is declared in its layout, and a wrong link has a page of its own', () => {
  const layout = read(path.join(root, 'app', '_layout.tsx'));
  const screens = walk(path.join(root, 'app'))
    .map(f => path.relative(path.join(root, 'app'), f).split(path.sep).join('/').replace(/\.tsx$/, ''))
    .filter(name => !name.endsWith('_layout'))
    .map(name => (name.startsWith('(tabs)/') ? '(tabs)' : name));
  for (const name of new Set(screens)) assert.ok(layout.includes(`<Stack.Screen name="${name}"`), `${name} is missing from app/_layout.tsx`);
  assert.ok(screens.includes('+not-found'));
});
