const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));

const html = read('index.html');
const css = read('styles.css');
const js = read('app.js');
const diagnostic = json('data/diagnostic.json');
const legacy = json('data/lessons-a1.json');
const expanded = json('data/lessons-expanded-batch1.json');
const lessons = [...legacy, ...expanded];
const roadmap = json('data/roadmap.json');
const explanations = json('data/explanations.json');
const curriculum = json('data/curriculum-a1-c1.json');
const manifest = json('data/content-manifest.json');\nconst lessonSchema = json('data/schema/lesson-v2.schema.json');

assert.match(js, /const STORAGE_KEY = 'deutschCoach90'/);
assert.match(html, /href="styles\.css"/);
assert.match(html, /src="app\.js" defer/);
assert.doesNotMatch(html, /<style[\s>]/i);
assert.doesNotMatch(html, /<script(?![^>]*src=)[^>]*>[\s\S]*?<\/script>/i);
assert.equal(diagnostic.length, 36);
assert.equal(legacy.length, 13);
assert.equal(expanded.length, 18);
assert.equal(roadmap.length, 7);
assert.equal(Object.keys(curriculum.levels).join(','), 'A1,A2,B1,B2,C1');
assert.deepEqual(Object.fromEntries(Object.entries(curriculum.levels).map(([k,v])=>[k,v.bai.length])), {A1:18,A2:10,B1:10,B2:10,C1:8});
assert.equal(manifest.completeLessonIds.length, 18);\nassert.equal(manifest.schemaVersion, 2);\nassert.deepEqual(manifest.languages, ['de','vi','en']);\nassert.ok(manifest.lessonBatches.includes('data/lessons-expanded-batch1.json'));\nassert.equal(lessonSchema.properties.schemaVersion.const, 2);\nassert.deepEqual(lessonSchema.properties.languages.items.enum, ['de','vi','en']);

const quizTotal = lessons.reduce((total, lesson) => total + lesson.quiz.length, 0);
assert.equal(quizTotal, 310);
assert.equal(Object.keys(explanations).length, quizTotal);
lessons.forEach((lesson, lessonIndex) => {
  assert.ok(lesson.patterns.length >= 2, `${lesson.id} needs sentence patterns`);
  assert.ok(lesson.words.length >= 10 && lesson.words.length <= 12, `${lesson.id} needs 10–12 vocabulary items`);
  assert.ok(lesson.quiz.length >= 10, `${lesson.id} needs at least 10 questions`);
  assert.ok((lesson.dialogue || []).length >= 4, `${lesson.id} needs a dialogue`);
  assert.ok((lesson.build || []).length >= 3, `${lesson.id} needs three sentence-building tasks`);
  assert.ok((lesson.writing || []).length >= 3, `${lesson.id} needs three writing prompts`);
  assert.ok(lesson.reading?.text && lesson.reading?.translation, `${lesson.id} needs reading and translation`);
  lesson.quiz.forEach((question, questionIndex) => {
    const explanation = explanations[`lesson${lessonIndex}q${questionIndex}`];
    assert.ok(explanation, `Missing explanation ${lesson.id} question ${questionIndex}`);
    assert.ok(explanation.simple && explanation.example && explanation.vi && explanation.en);
    assert.equal(new Set([explanation.simple, explanation.example, explanation.vi, explanation.en]).size, 4,
      `The four explanations should differ: ${lesson.id} q${questionIndex}`);
    assert.ok(Number.isInteger(question[2]) && question[2] >= 0 && question[2] < question[1].length);
  });
});
for (const [level, data] of Object.entries(curriculum.levels)) {
  const complete = data.bai.filter((topic) => lessons.some((lesson) => lesson.id === topic[0]));
  assert.equal(complete.length, manifest.levels[level].fullTopics, `${level} module count mismatch`);
}
for (const q of diagnostic) {
  assert.ok(Array.isArray(q[1]) && q[1].length >= 2);
  assert.ok(Number.isInteger(q[2]) && q[2] >= 0 && q[2] < q[1].length);
}
assert.equal(diagnostic.filter(q => q[4] === 'listening' && q[5]).length, 2);
assert.equal(legacy[10].words.filter((word) => word[1] === 'Bahnhof').length, 1);
assert.doesNotMatch(JSON.stringify(lessons), /sở hữu cách giống cái/);
assert.doesNotMatch(JSON.stringify(lessons), /"—"/);
assert.match(js, /version: 7/);\nassert.match(js, /lessonBatches/);\nassert.match(js, /normalizeLesson/);\nassert.match(js, /reconcileStableLessonIds/);
assert.match(js, /migrateLessonStep/);
assert.match(js, /const intervals = \[1, 3, 7, 14\]/);
assert.match(js, /item\.due = Date\.now\(\) \+ DAY/);
assert.match(js, /data-reveal-review/);
assert.match(js, /capitalizationIssues/);
assert.match(js, /data-explain="en"/);
assert.match(js, /step === 3/);
assert.match(js, /data-read-q/);
assert.match(js, /data-build-token/);
assert.match(css, /\.option:disabled\{opacity:1/);
assert.match(css, /\.catalog-row/);

function luminance(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((n) => n / 255);
  const linear = channels.map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
assert.ok(contrast('#526177', '#ffffff') >= 4.5);
assert.ok(contrast('#145c3c', '#e2f5eb') >= 4.5);
assert.ok(contrast('#8f2020', '#fde8e7') >= 4.5);
assert.ok(contrast('#76500b', '#fff6df') >= 4.5);
console.log(`PASS: content validation (${lessons.length} lessons, ${quizTotal} quiz items, ${diagnostic.length} placement questions, ${Object.keys(explanations).length} bilingual explanations, 56 curriculum topics).`);