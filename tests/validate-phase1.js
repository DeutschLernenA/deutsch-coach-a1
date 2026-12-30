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
const manifest = json('data/content-manifest.json');
const lessonSchema = json('data/schema/lesson-v2.schema.json');
const batch2 = json('data/lessons-expanded-batch2.json');

assert.match(js, /deutschCoachProgressV2:/);
assert.match(js, /PROFILES_KEY/);
assert.match(js, /switchProfile/);
assert.match(js, /function showProfileMenu/);
assert.match(js, /Đổi hồ sơ/);
assert.match(js, /Hồ sơ mới/);
assert.match(js, /reviewDiagnostic/);
assert.match(js, /answer === question\[2\] \? Date\.now\(\) \+ 3 \* DAY : Date\.now\(\)/);
assert.match(html, /id="profileBar"/);
assert.match(css, /\.profile-menu/);
assert.match(html, /id="vocabStat"/);
assert.match(html, /class="profile-switch" id="switchProfile"/);
assert.match(js, /nameInput\.classList\.toggle\(\x27hide\x27, Boolean\(learnerProfile\.name\)\)/);
assert.match(js, /saveButton\.classList\.toggle\(\x27hide\x27, Boolean\(learnerProfile\.name\)\)/);
assert.match(html, /Số ngày học/);
assert.doesNotMatch(html, /0\/90/);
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
assert.equal(manifest.completeLessonIds.length, 45);
assert.equal(manifest.schemaVersion, 2);
assert.deepEqual(manifest.lessonBatches, ['data/lessons-expanded-batch1.json', 'data/lessons-expanded-batch2.json']);
assert.equal(batch2.length, 27);
const catalogueIds = [...legacy, ...expanded, ...batch2].map((lesson) => lesson.id);
assert.equal(catalogueIds.length, 58);
assert.equal(new Set(catalogueIds).size, catalogueIds.length, 'Lesson IDs must be globally unique across all batches.');
assert.equal(manifest.completeLessonIds.length, 45);
assert.equal(new Set(manifest.completeLessonIds).size, manifest.completeLessonIds.length);
assert.deepEqual(manifest.contentIdPolicy.scope, 'global-catalogue');
batch2.forEach((lesson, lessonOffset) => {
  assert.equal(lesson.schemaVersion, 2);
  assert.match(lesson.id, /^(A1|A2|B1|B2|C1)-\d{2}$/);
  assert.deepEqual(lesson.languages, ['de', 'vi', 'en']);
  assert.ok(lesson.translation.vi && lesson.translation.en);
  assert.equal(lesson.patterns.length, 3);
  lesson.patterns.forEach((pattern) => {
    assert.ok(pattern.de && pattern.vi && pattern.en);
    assert.ok(pattern.explanation?.vi && pattern.explanation?.en);
  });
  assert.equal(lesson.vocabulary.length, 10);
  lesson.vocabulary.forEach((word) => { assert.ok(word.word && word.translation?.vi && word.translation?.en); if (word.article) assert.ok(word.plural, `${lesson.id}: noun ${word.word} needs plural form`); });
  assert.ok(lesson.dialogue.length >= 4);
  lesson.dialogue.forEach((line) => assert.ok(line.de && line.vi && line.en));
  assert.ok(lesson.reading?.text && lesson.reading.translation?.vi && lesson.reading.translation?.en);
  assert.ok(lesson.reading.questions?.length >= 1);
  lesson.reading.questions.forEach((q) => assert.ok(q.prompt && q.options?.length >= 2 && Number.isInteger(q.answerIndex) && q.answerIndex < q.options.length));
  assert.equal(lesson.quiz.length, 10);
  lesson.quiz.forEach((question, questionIndex) => {
    assert.ok(question.prompt && question.options.length >= 2);
    assert.ok(Number.isInteger(question.answerIndex) && question.answerIndex >= 0 && question.answerIndex < question.options.length);
    assert.ok(question.explanation?.vi && question.explanation?.en);
    const explanation = explanations[`lesson${31 + lessonOffset}q${questionIndex}`];
    assert.ok(explanation?.simple && explanation?.example && explanation?.vi && explanation?.en);
  });
  assert.equal(lesson.build.length, 3);
  assert.equal(lesson.writing.length, 3);
});
assert.deepEqual(manifest.languages, ['de','vi','en']);
assert.ok(manifest.lessonBatches.includes('data/lessons-expanded-batch1.json'));
assert.equal(lessonSchema.properties.schemaVersion.const, 2);
assert.deepEqual(lessonSchema.properties.languages.items.enum, ['de','vi','en']);

const quizTotal = lessons.reduce((total, lesson) => total + lesson.quiz.length, 0);
assert.equal(quizTotal, 310);
assert.ok(Object.keys(explanations).length >= quizTotal);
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
  const complete = data.bai.filter((topic) => [...lessons, ...batch2].some((lesson) => lesson.id === topic[0]));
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
assert.match(js, /version: 8/);
assert.match(js, /lessonBatches/);
assert.match(js, /normalizeLesson/);
assert.match(js, /reconcileStableLessonIds/);
assert.match(js, /migrateLessonStep/);
assert.match(read('study-engine.js'), /REVIEW_INTERVALS = Object\.freeze\(\[1, 3, 7, 14\]\)/);
assert.match(js, /existing\.due = Date\.now\(\) \+ DAY/);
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
console.log(`PASS: content validation (${catalogueIds.length} lessons, ${lessons.reduce((n, l) => n + l.quiz.length, 0) + batch2.reduce((n, l) => n + l.quiz.length, 0)} quiz items, ${diagnostic.length} placement questions, ${Object.keys(explanations).length} explanation records, 56 curriculum topics).`);
assert.match(js, /function placementTrack/);
assert.match(js, /recommendedLevel/);
assert.match(js, /không bắt buộc đi tuần tự từ bài chào hỏi/);
assert.match(js, /domainTopics/);
assert.match(JSON.stringify(legacy), /Guten Morgen, Anna!/);
assert.match(JSON.stringify(legacy.find((lesson) => lesson.id === 'A1-01').reading.questions[0]), /Wie geht es dir/);

assert.match(js, /function readingOptionVi/);
assert.match(js, /function uniqueReadingText/);
assert.match(js, /chuyển thẳng sang câu hỏi vận dụng để tránh lặp nội dung/);
assert.match(js, /Thông tin này không được nêu trong bài đọc/);

const allLessons = [...legacy, ...expanded, ...batch2];
assert.equal(allLessons.length, 58);
assert.equal(allLessons.reduce((sum, lesson) => sum + lesson.quiz.length, 0), 580);
for (const lesson of allLessons) {
  for (const [index, question] of lesson.quiz.entries()) {
    const options = Array.isArray(question) ? question[1] : question.options;
    const answerIndex = Array.isArray(question) ? question[2] : question.answerIndex;
    assert.ok(Array.isArray(options) && options.length >= 2, `${lesson.id} q${index}: options missing`);
    assert.ok(Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length, `${lesson.id} q${index}: answer index out of range`);
    assert.equal(new Set(options.map((option) => String(option).trim().toLocaleLowerCase())).size, options.length, `${lesson.id} q${index}: duplicate answer options`);
  }
  const dialogueLines = (lesson.dialogue || []).map((line) => String(line.de || '').trim().toLocaleLowerCase());
  assert.equal(new Set(dialogueLines).size, dialogueLines.length, `${lesson.id}: repeated dialogue lines`);
  for (const [index, question] of (lesson.reading?.questions || []).entries()) {
    const options = Array.isArray(question) ? question[1] : question.options;
    const answerIndex = Array.isArray(question) ? question[2] : question.answerIndex;
    assert.ok(Array.isArray(options) && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length, `${lesson.id} reading q${index}: invalid answer mapping`);
  }
}
assert.equal(legacy.find((lesson) => lesson.id === 'A1-01').reading.questions[0][2], 0);
assert.match(legacy.find((lesson) => lesson.id === 'A1-01').reading.questions[0][0], /Wie geht es dir/);

assert.match(html, /id="startA0"/);
assert.match(js, /startA0/);
assert.match(js, /Sao chép câu hỏi để hỏi AI/);

assert.match(html, /data-page="practice"/);
assert.match(html, /id="p2Reading"/);
assert.match(html, /id="p2Writing"/);
assert.match(html, /id="p2Diagnosis"/);
assert.match(html, /phase2\.js/);
assert.match(js, /version: 8/);
assert.match(js, /state\.phase2/);
assert.match(js, /renderPhase2/);

assert.match(js, /schemaVersion: 8/);
assert.match(js, /const topicTag = item.topicTag \|\| engine.skillLabel\(skillTag\)/);
assert.match(js, /Bước 1\/2/);
assert.match(js, /Bước 2\/2/);
assert.match(js, /dataSafety\.validateBackup\(imported\)/);
assert.match(js, /Dữ liệu hiện tại được giữ nguyên/);
assert.match(js, /serviceWorker\.register/);
assert.match(read('phase2.js'), /value="25"/);
assert.match(read('phase2.js'), /p2CopyContext/);
assert.match(read('phase2.js'), /updatedAt:Date\.now\(\)/);
