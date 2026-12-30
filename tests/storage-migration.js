const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const storage = new Map();
const original = {
  version: 4,
  completed: [1, 4],
  activeLesson: 3,
  activeStep: 2,
  lessonProgress: { 1: true, 4: true },
  reviews: [{ id: 'old-review', title: 'Câu cũ', detail: 'Ghi chú đã có', step: 1, due: 1000 }],
  mistakes: [{ id: 'old-mistake', title: 'Lỗi cũ', detail: 'Giải thích cũ' }],
  studyDays: ['2026-12-29'],
  streak: 1,
  theme: 'light'
};
storage.set('deutschCoach90', JSON.stringify(original));
storage.set('deutschCoachProfileV1', JSON.stringify({ id: 'test-profile', name: 'Test' }));

class FakeElement {
  constructor(id) {
    this.id = id;
    this.dataset = {};
    this.style = {};
    this.classList = { toggle() {}, add() {}, remove() {} };
    this.textContent = '';
    this.innerHTML = '';
    this.disabled = false;
    this.onclick = null;
  }
  addEventListener() {}
  querySelectorAll() { return []; }
}
const elements = new Map();
const document = {
  documentElement: { dataset: {} },
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement(tag) { return new FakeElement(tag); }
};
const localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null; },
  setItem(key, value) { storage.set(key, String(value)); }
};
const fetch = async (url) => ({
  ok: true,
  async json() { return JSON.parse(fs.readFileSync(path.join(root, url), 'utf8')); }
});
const browserWindow = { addEventListener() {}, crypto: { randomUUID: () => 'test-profile' } };
const context = {
  window: browserWindow,
  document,
  localStorage,
  fetch,
  structuredClone,
  crypto: { randomUUID: () => 'test-profile' },
  console,
  Date,
  Math,
  Set,
  Map,
  JSON,
  Promise,
  Blob: class Blob {},
  URL: { createObjectURL() {}, revokeObjectURL() {} },
  confirm: () => false
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'data-safety.js'), 'utf8'), context, { filename: 'data-safety.js' });
vm.runInNewContext(fs.readFileSync(path.join(root, 'study-engine.js'), 'utf8'), context, { filename: 'study-engine.js' });
vm.runInNewContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), context, { filename: 'app.js' });

setTimeout(() => {
  const migrated = JSON.parse(storage.get('deutschCoachProgressV2:test-profile'));
  assert.equal(migrated.version, 8);
  assert.equal(migrated.schemaVersion, 8);
  assert.deepEqual(migrated.phase2, { reading: null, writing: [] });
  assert.deepEqual(Array.from(migrated.completedLessonIds), ['A1-02', 'A1-06']);
  assert.equal(migrated.activeLessonId, 'A1-SUPP-01');
  assert.equal(migrated.lessonSession.lessonId, 'A1-SUPP-01');
  assert.deepEqual(Array.from(migrated.completed), [1, 4]);
  assert.equal(migrated.activeLesson, 3);
  assert.equal(migrated.activeStep, 3);
  assert.equal(migrated.lessonSession.lessonIndex, 3);
  assert.equal(migrated.lessonSession.step, 3);
  assert.equal(migrated.reviews[0].prompt, 'Câu cũ');
  assert.equal(migrated.reviews[0].answer, 'Ghi chú đã có');
  assert.equal(migrated.mistakes[0].id, 'old-mistake');
  assert.deepEqual(Array.from(migrated.studyDays), ['2026-12-29']);
  assert.equal(document.getElementById('lessonStat').textContent, 2);
  console.log('PASS: legacy localStorage migrates into a profile-scoped key and preserves progress.');
}, 600);