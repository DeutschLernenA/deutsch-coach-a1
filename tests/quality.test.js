'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const json = (relative) => JSON.parse(read(relative));
const DAY = 86_400_000;

function testSourceSyntax() {
  for (const file of ['app.js', 'phase2.js', 'data-safety.js', 'study-engine.js', 'vocabulary-engine.js', 'anki.js']) {
    assert.doesNotThrow(() => new Function(read(file)), `${file} phải có cú pháp JavaScript hợp lệ.`);
  }
}

function testCurriculumAndContent() {
  const diagnostic = json('data/diagnostic.json');
  const legacy = json('data/lessons-a1.json');
  const batch1 = json('data/lessons-expanded-batch1.json');
  const batch2 = json('data/lessons-expanded-batch2.json');
  const curriculum = json('data/curriculum-a1-c1.json');
  const manifest = json('data/content-manifest.json');
  const pwaManifest = json('manifest.webmanifest');
  const explanations = json('data/explanations.json');
  const lessons = [...legacy, ...batch1, ...batch2];
  const ids = lessons.map((lesson) => lesson.id);
  const quizCount = lessons.reduce((sum, lesson) => sum + (lesson.quiz || []).length, 0);
  const topicCount = Object.values(curriculum.levels).reduce((sum, level) => sum + (level.bai || []).length, 0);

  assert.equal(diagnostic.length, 36, 'Bài kiểm tra đầu vào phải có 36 câu.');
  assert.equal(legacy.length, 13, '13 bài A1 nền phải được giữ nguyên.');
  assert.equal(batch1.length, 18, 'Batch 1 phải có 18 mô-đun.');
  assert.equal(batch2.length, 27, 'Batch 2 phải có 27 mô-đun.');
  assert.equal(lessons.length, 58, 'Tổng số mô-đun phải là 58.');
  assert.equal(new Set(ids).size, ids.length, 'Không được trùng ID bài học.');
  assert.equal(topicCount, 56, 'Khung CEFR phải có 56 chủ đề.');
  assert.equal(quizCount, 580, 'Tổng số câu quiz phải bằng 580.');
  assert.ok(Object.keys(explanations).length >= quizCount, 'Mỗi câu quiz phải có giải thích tương ứng.');
  assert.equal(manifest.storageSchemaVersion, 8, 'Manifest phải khớp schemaVersion 8 của ứng dụng.');
  assert.equal(pwaManifest.display, 'standalone', 'PWA manifest phải ở chế độ standalone.');
  assert.deepEqual(pwaManifest.icons.map((icon) => icon.sizes).sort(), ['any']);
  assert.equal(manifest.lessonBatches.length, 2, 'Manifest phải khai báo đủ hai batch bài học.');
  assert.ok(lessons.every((lesson) => lesson.quiz && lesson.quiz.length >= 8), 'Mỗi mô-đun phải có đủ câu hỏi luyện tập.');

  for (const [level, data] of Object.entries(curriculum.levels)) {
    const full = (data.bai || []).filter((topic) => lessons.some((lesson) => lesson.id === topic[0]));
    assert.equal(full.length, data.bai.length, `${level} phải có bài đầy đủ cho mọi chủ đề trong khung hiện tại.`);
  }
  return { lessons: lessons.length, topics: topicCount, quizzes: quizCount, explanations: Object.keys(explanations).length };
}

function loadBrowserModule(relative, name) {
  const window = {};
  vm.runInNewContext(read(relative), { window, console, Date, Math, Object, Array, Number, String, Map, Set });
  assert.ok(window[name], `${relative} phải khởi tạo ${name}.`);
  return window[name];
}

function testStudyEngine() {
  const engine = loadBrowserModule('study-engine.js', 'DeutschCoachEngine');
  const expected = {
    article: 'artikel', Artikel: 'artikel', plural: 'plural', Akkusativ: 'kasus',
    case: 'kasus', Negation: 'negation', Verbposition: 'verbposition',
    vocabulary: 'wortschatz', reading: 'lesen', listening: 'hoeren',
    writing: 'schreiben', verb: 'verben'
  };
  for (const [input, output] of Object.entries(expected)) {
    assert.equal(engine.normalizeSkillTag(input), output, `Kỹ năng ${input} phải được chuẩn hóa thành ${output}.`);
  }

  const stats = {};
  for (let i = 0; i < 4; i += 1) engine.recordSkillResult(stats, 'artikel', false, 100 + i);
  engine.recordSkillResult(stats, 'artikel', true, 105);
  engine.recordSkillResult(stats, 'lesen', false, 106);
  assert.equal(engine.diagnoseWeaknesses({ lesen: { attempts: 2, correct: 0, incorrect: 2 } }).length, 0,
    'Không kết luận điểm yếu khi dữ liệu dưới ngưỡng 5 lượt.');
  const weak = engine.diagnoseWeaknesses(stats);
  assert.equal(weak.length, 1, 'Phải xác định được nhóm đủ dữ liệu.');
  assert.equal(weak[0].tag, 'artikel');
  assert.equal(weak[0].attempts, 5);
  assert.equal(weak[0].incorrect, 4);

  const now = 1_800_000_000_000;
  let item = { id: 'x', step: 0, due: now + DAY };
  assert.equal(engine.REVIEW_INTERVALS.join(','), '1,3,7,14', 'Không được thay đổi lịch SRS.');
  item = engine.advanceReview(item, true, now);
  assert.equal(item.step, 1);
  assert.equal(item.due, now + 3 * DAY);
  item = engine.advanceReview(item, true, now);
  assert.equal(item.step, 2);
  assert.equal(item.due, now + 7 * DAY);
  item = engine.advanceReview(item, true, now);
  assert.equal(item.step, 3);
  assert.equal(item.due, now + 14 * DAY);
  item = engine.advanceReview(item, false, now);
  assert.equal(item.step, 0);
  assert.equal(item.due, now + DAY);
  assert.equal(item.lapses, 1);

  const due = [];
  for (let i = 0; i < 8; i += 1) due.push({ id: `a${i}`, skillTag: 'artikel', due: now - DAY, wrongCount: i % 3 });
  for (let i = 0; i < 8; i += 1) due.push({ id: `l${i}`, skillTag: 'lesen', due: now - DAY, wrongCount: i % 3 });
  due.push({ id: 'future', skillTag: 'artikel', due: now + DAY });
  due.push({ id: 'a0', skillTag: 'artikel', due: now - DAY });
  const session = engine.selectDueReviews(due, now, 4);
  assert.equal(session.length, 4, 'Phiên ôn phải tuân thủ giới hạn 20 (ở đây test 4).');
  assert.equal(new Set(session.map((x) => x.id)).size, 4, 'Không lặp bản ghi trong một phiên.');
  assert.equal(session.filter((x) => x.skillTag === 'artikel').length, 2, 'Hàng đợi phải phân bổ đều giữa các nhóm.');
  assert.equal(session.filter((x) => x.skillTag === 'lesen').length, 2, 'Hàng đợi phải phân bổ đều giữa các nhóm.');
  assert.ok(!session.some((x) => x.id === 'future'), 'Không đưa mục chưa đến hạn vào phiên.');
  assert.equal(engine.selectDueReviews(due, now, 10, 'lesen').every((x) => x.skillTag === 'lesen'), true,
    'Lọc kỹ năng phải thực sự lọc hàng đợi.');
  return { skills: Object.keys(engine.SKILLS).length, weakness: weak[0].tag, schedule: engine.REVIEW_INTERVALS };
}

function testDataSafety() {
  const safety = loadBrowserModule('data-safety.js', 'DeutschCoachDataSafety');
  const storageMap = new Map();
  const storage = {
    getItem: (key) => storageMap.has(key) ? storageMap.get(key) : null,
    setItem: (key, value) => storageMap.set(key, String(value)),
    removeItem: (key) => storageMap.delete(key)
  };
  storage.setItem('bad', '{');
  assert.equal(safety.readJSON(storage, 'bad').status, 'invalid');
  assert.equal(safety.readJSON(storage, 'missing').status, 'missing');
  const unavailable = { getItem() { throw new Error('blocked'); } };
  assert.equal(safety.readJSON(unavailable, 'x').status, 'unavailable');
  assert.equal(safety.validateBackup({ completed: [], reviews: [] }).ok, false,
    'JSON chỉ có hai mảng rỗng không được xem là bản sao lưu hợp lệ.');
  assert.equal(safety.validateBackup({ schemaVersion: 8, completed: [], reviews: [], studyDays: [] }).ok, true,
    'Bản xuất hợp lệ với schemaVersion vẫn có thể rỗng nếu người học chưa bắt đầu.');
  assert.equal(safety.validateBackup({ schemaVersion: 999, completed: [], reviews: [] }).ok, false);
  assert.equal(safety.validateBackup({ schemaVersion: 8, completed: [1.5], reviews: [] }).ok, false);
  const before = storage.getItem('bad');
  const write = safety.writeJSON({ setItem() { throw new Error('quota'); } }, 'bad', { completed: [], reviews: [] });
  assert.equal(write.ok, false);
  assert.equal(storage.getItem('bad'), before, 'Thao tác ghi thất bại không làm thay đổi dữ liệu cũ.');
  return { corruptRead: 'preserved', emptyImport: 'rejected', schemaVersion: 8 };
}

function testAnki() {
  const base64 = Array.from({ length: 6 }, (_, index) => read(`data/anki-full-${String(index).padStart(2, '0')}.txt`).trim()).join('');
  const data = JSON.parse(zlib.gunzipSync(Buffer.from(base64, 'base64')).toString('utf8'));
  const entries = data.entries;
  const levels = Object.fromEntries(['A1', 'A2', 'B1', 'B2+'].map((level) => [level, entries.filter((entry) => entry.level === level).length]));
  const quality = Object.fromEntries(['candidate-no-automatic-review-flag', 'review-required'].map((status) => [status, entries.filter((entry) => entry.quality?.status === status).length]));
  assert.equal(data.schemaVersion, 2);
  assert.equal(entries.length, 5009, 'Phải đưa toàn bộ 5.009 ghi chú vào kho.');
  assert.equal(data.source.cardsRead, 10018);
  assert.equal(data.source.sha256, '9d537e6ed9e386311edde4f88ae362a59aadbcd644d05effbe620135fe1d720e');
  assert.deepEqual(levels, { A1: 655, A2: 590, B1: 1826, 'B2+': 1938 });
  assert.deepEqual(quality, { 'candidate-no-automatic-review-flag': 2896, 'review-required': 2113 });
  assert.equal(new Set(entries.map((entry) => entry.ankiNoteId)).size, 5009, 'Không được trùng Anki note ID.');
  assert.equal(entries.filter((entry) => entry.meanings?.some((meaning) => meaning.definitionEN)).length, 5007);
  assert.ok(entries.every((entry) => entry.topic === null), 'Không tự gán chủ đề khi nguồn không cung cấp.');
  assert.equal(entries.filter((entry) => entry.partOfSpeech?.includes('noun')).length, 2436);
  assert.equal(data.auditSummary.missingPluralInformation, 254);
  assert.equal(data.auditSummary.articleGenderConflicts, 13);
  assert.equal(entries.filter((entry) => entry.level === 'B2+' && entry.quality?.flags?.includes('B2_plus_not_split_into_B2_and_C1')).length, 1938, 'Không được giả tách B2+ thành B2/C1.');
  assert.ok(entries.every((entry) => JSON.stringify(entry.plural) === JSON.stringify(entry.german?.plural)), 'Trường số nhiều hợp nhất phải giữ nguyên dữ liệu nguồn.');
  const articlePool = entries.filter((entry) => entry.german?.articleStatus === 'source-agrees');
  assert.ok(articlePool.every((entry) => ['der', 'die', 'das'].includes(entry.german.article || entry.german.articleInDisplay)), 'Chỉ dùng mạo từ có provenance rõ.');
  const pluralPool = entries.filter((entry) => entry.plural?.status === 'explicit-form-present');
  assert.equal(pluralPool.length, 4, 'Chỉ bốn mục có dạng số nhiều đầy đủ được nguồn ghi rõ.');
  return { entries: entries.length, levels, englishMeanings: 5007, nouns: 2436, quality, sourceCards: 10018 };
}

function testVocabularyEngine() {
  const context = { window: {} };
  vm.runInNewContext(read('vocabulary-engine.js'), context);
  const engine = context.window.DeutschCoachVocabEngine;
  assert.ok(engine, 'Vocabulary engine phải khởi tạo được.');

  const base64 = Array.from({ length: 6 }, (_, index) => read(`data/anki-full-${String(index).padStart(2, '0')}.txt`).trim()).join('');
  const data = JSON.parse(zlib.gunzipSync(Buffer.from(base64, 'base64')).toString('utf8'));
  const pool = data.entries;
  const kommen = pool.find((entry) => entry.german?.display?.startsWith('kommen,'));
  assert.ok(kommen, 'Nguồn Anki phải có mục kommen.');
  assert.equal(engine.wordOf(kommen), 'kommen');
  assert.equal(engine.explanationOf(kommen).primaryMeaning, 'to come');
  assert.ok(engine.displayForms(kommen).some((form) => form.person === 'ich' && form.form === 'komme'),
    'Mặt sau thẻ kommen phải giữ dạng ich komme.');
  assert.ok(engine.examplesOf(kommen).some((example) => example.de === 'Wir kommen morgen Abend zu dir.'),
    'Mặt sau phải có ví dụ tiếng Đức.');
  assert.ok(engine.examplesOf(kommen).some((example) => example.en.includes('come to your place')),
    'Mặt sau phải giữ nghĩa câu ví dụ tiếng Anh.');

  const meaning = engine.makeQuestion(kommen, pool, 'meaning');
  assert.ok(meaning);
  assert.equal(meaning.answer, 'to come');
  assert.equal(meaning.options[meaning.answerIndex], meaning.answer);
  assert.equal(new Set(meaning.options).size, meaning.options.length, 'Không được có đáp án trùng nhau.');

  const form = engine.makeQuestion(kommen, pool, 'form');
  assert.ok(form, 'Động từ có bảng chia phải tạo được câu hỏi chia dạng.');
  assert.ok(form.answer, 'Câu hỏi chia dạng phải có đáp án nguồn.');

  const noun = pool.find((entry) => entry.partOfSpeech?.includes('noun') && entry.german?.articleStatus === 'source-agrees');
  const article = engine.makeQuestion(noun, pool, 'article');
  assert.ok(article);
  assert.ok(['der', 'die', 'das'].includes(article.answer));
  assert.deepEqual([...article.options].sort(), ['das', 'der', 'die']);

  const now = 1_800_000_000_000;
  const firstGood = engine.applyRating({}, 'good', now);
  assert.equal(firstGood.dueAt, now + DAY, 'Lần đầu nhớ đúng phải được ôn lại sau một ngày.');
  const secondGood = engine.applyRating(firstGood, 'good', now);
  assert.equal(secondGood.dueAt, now + 3 * DAY, 'Lần nhớ đúng tiếp theo chuyển sang ba ngày.');
  assert.equal(secondGood.status, 'learning', 'Không được đánh dấu thành thạo chỉ nhờ trả lời đúng hai lần liên tiếp ngay trong cùng ngày.');
  const spacedGood = engine.applyRating(secondGood, 'good', now + 3 * DAY);
  assert.equal(spacedGood.status, 'known', 'Chỉ đánh dấu đã nhớ vững sau một lần truy xuất đúng khi thẻ thực sự đến hạn.');
  const again = engine.applyRating({}, 'again', now);
  assert.equal(again.dueAt, now + 10 * 60 * 1000, 'Thẻ chưa nhớ phải được lặp lại sau vài phút.');
  assert.equal(again.incorrect, 1);
  assert.equal(again.status, 'learning');
  return { headword: engine.wordOf(kommen), meaning: engine.explanationOf(kommen).primaryMeaning,
    conjugation: 'ich komme', exampleCount: engine.examplesOf(kommen).length,
    firstIntervals: [1, 3], againMinutes: 10 };
}

function testIntegrationFiles() {
  const html = read('index.html');
  const app = read('app.js');
  const phase2 = read('phase2.js');
  const sw = read('sw.js');
  const manifest = read('manifest.webmanifest');
  for (const script of ['data-safety.js', 'study-engine.js', 'app.js', 'phase2.js', 'vocabulary-engine.js', 'anki.js']) {
    assert.ok(html.includes(`src="${script}"`), `index.html thiếu ${script}.`);
  }
  assert.ok(html.includes('data-page="vocabulary"') && html.includes('id="ankiList"'), 'Trang từ vựng phải được nối vào điều hướng.');
  assert.ok(html.includes('data-vocab-mode="flashcards"') && html.includes('data-vocab-mode="learn"') && html.includes('data-vocab-mode="library"'), 'Phải có đủ chế độ thẻ, luyện nhớ và tra từ.');
  assert.ok(html.includes('id="ankiStudyArea"'), 'Phải có vùng học flashcard chính.');
  const vocabStart = html.indexOf('<section id="vocabularyPage"');
  const vocabEnd = html.indexOf('<section id="practicePage"', vocabStart);
  const assistantAt = html.indexOf('id="vocabularyAssistant"');
  assert.ok(vocabStart >= 0 && vocabEnd > vocabStart, 'Trang từ vựng phải có ranh giới section hợp lệ.');
  assert.ok(assistantAt > html.indexOf('id="ankiStudyArea"') && assistantAt < vocabEnd, 'Phần hỏi AI phải nằm bên dưới nội dung flashcard trong tab từ vựng.');
  assert.equal((html.match(/id="askInput"/g) || []).length, 1, 'Không được nhân đôi ô nhập câu hỏi.');
  const styles = read('styles.css');
  assert.ok(styles.includes('.vocab-answer-option.is-correct') && styles.includes('.vocab-answer-option.is-wrong'), 'Đáp án đúng/sai phải có màu xanh/đỏ.');
  assert.ok(styles.includes('.vocab-feedback.is-correct') && styles.includes('.vocab-feedback.is-wrong'), 'Phản hồi đúng/sai phải có trạng thái màu riêng.');
  assert.ok(app.includes("'review', 'vocabulary', 'practice'"), 'Bộ điều khiển tab phải bật/tắt được vocabularyPage.');
  const vocabApp = read('anki.js');
  const openVocabulary = vocabApp.slice(vocabApp.indexOf('async function renderAnkiPage()'), vocabApp.indexOf('function bindControls()'));
  assert.ok(openVocabulary.includes("mode = 'flashcards';"), 'Mỗi lần mở tab từ vựng phải khởi động bằng Flashcards.');
  assert.ok(vocabApp.includes('renderCardExplanation') && vocabApp.includes('renderQuizFeedback'), 'Đúng và sai đều phải hiện giải thích đầy đủ.');
  assert.ok(vocabApp.includes('api()?.addMistake') && vocabApp.includes('api()?.recordSkillResult'), 'Lỗi và kết quả phải cập nhật lịch ôn/kỹ năng.');
  assert.ok(vocabApp.includes('vocabDontKnow') && vocabApp.includes('answerQuiz(-1)'), 'Người học phải có lựa chọn không biết.');
  assert.ok(vocabApp.includes('vocab-verb-note') && vocabApp.includes('ich'), 'Giải thích động từ phải làm rõ dạng chia với ich.');
  assert.ok(vocabApp.includes('vocabularyStudy'), 'Tiến độ học thẻ phải được lưu trong hồ sơ người dùng.');
  assert.ok(html.includes('ankiLevelFilter') && html.includes('A1–B2+'), 'Trang từ vựng phải có bộ lọc CEFR tới B2+.');
  assert.ok(html.includes('Tất cả cấp độ'), 'Mặc định phải mở toàn bộ vốn từ.');
  assert.ok(html.includes('rel="manifest"') && html.includes('assets/icon.svg'), 'index phải liên kết PWA manifest và icon.');
  assert.ok(manifest.includes('standalone') && manifest.includes('assets/icon.svg'));
  assert.ok(app.includes('statePersistenceBlocked') && app.includes('validateBackup'), 'App phải có khóa bảo vệ ghi và validation import.');
  assert.ok(app.includes('selectDueReviews') && app.includes('diagnoseWeaknesses'), 'App phải sử dụng engine học tập.');
  assert.ok(phase2.includes('getWeaknesses') && phase2.includes('recordSkillResult'), 'Đọc hiểu phải dùng thống kê kỹ năng chung.');
  for (const asset of ['index.html', 'manifest.webmanifest', 'assets/icon.svg', 'styles.css', 'data-safety.js', 'study-engine.js', 'app.js', 'phase2.js', 'vocabulary-engine.js', 'anki.js', 'data/anki-full-00.txt', 'data/anki-full-01.txt', 'data/anki-full-02.txt', 'data/anki-full-03.txt', 'data/anki-full-04.txt', 'data/anki-full-05.txt', 'data/lessons-expanded-batch2.json']) {
    assert.ok(sw.includes(asset), `Service Worker thiếu asset ${asset}.`);
  }
  assert.ok(sw.includes('deutsch-coach-a1-v5-vocabulary-tab-fix'), 'Service Worker phải đổi cache version.');
  assert.ok(!sw.includes(".catch(()=>caches.match('./index.html'))"), 'Không được trả HTML làm phản hồi thay cho JSON/JS khi asset không tồn tại.');
}

const curriculum = testCurriculumAndContent();
const engine = testStudyEngine();
const safety = testDataSafety();
const anki = testAnki();
const vocabulary = testVocabularyEngine();
testIntegrationFiles();
testSourceSyntax();
console.log('PASS Deutsch Coach quality suite');
console.log(JSON.stringify({ curriculum, engine, safety, anki, vocabulary }, null, 2));