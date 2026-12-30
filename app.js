(() => {
  'use strict';

  const PROFILE_KEY = 'deutschCoachProfileV1';
  const PROFILES_KEY = 'deutschCoachProfilesV1';
  const dataSafety = window.DeutschCoachDataSafety;
  let profileRegistryIssue = '';
  const profileRead = dataSafety.readJSON(localStorage, PROFILES_KEY);
  let profiles = profileRead.status === 'ok' && Array.isArray(profileRead.value) ? profileRead.value : [];
  if (profileRead.status === 'invalid' || profileRead.status === 'unavailable' || (profileRead.status === 'ok' && !Array.isArray(profileRead.value))) {
    profileRegistryIssue = 'Không đọc được danh sách hồ sơ. Bản gốc được giữ nguyên và ứng dụng tạm không ghi đè danh sách này.';
  }
  const newProfileId = () => window.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  function loadProfile() {
    const activeRead = dataSafety.readJSON(localStorage, PROFILE_KEY);
    if (activeRead.status === 'ok' && activeRead.value && typeof activeRead.value.id === 'string' && activeRead.value.id) return activeRead.value;
    if (activeRead.status === 'invalid' || activeRead.status === 'unavailable') console.warn('Không đọc được hồ sơ đang chọn; không ghi đè dữ liệu gốc.', activeRead.error);
    const existing = profileRegistryIssue ? null : profiles.find(profile => profile && typeof profile.id === 'string' && profile.id);
    if (existing) {
      if (activeRead.status === 'missing' && !profileRegistryIssue) dataSafety.writeJSON(localStorage, PROFILE_KEY, existing);
      return existing;
    }
    return { id: newProfileId(), name: '' };
  }
  let learnerProfile = loadProfile();
  if (!profileRegistryIssue && !profiles.some((p) => p && p.id === learnerProfile.id)) profiles.push(learnerProfile);
  const storageKey = () => 'deutschCoachProgressV2:' + learnerProfile.id;
  function persistProfiles() {
    if (profileRegistryIssue) return false;
    let previousProfiles = null, previousActive = null;
    try {
      previousProfiles = localStorage.getItem(PROFILES_KEY);
      previousActive = localStorage.getItem(PROFILE_KEY);
      localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      localStorage.setItem(PROFILE_KEY, JSON.stringify(learnerProfile));
      return true;
    } catch (error) {
      try { if (previousProfiles === null) localStorage.removeItem(PROFILES_KEY); else localStorage.setItem(PROFILES_KEY, previousProfiles); } catch {}
      try { if (previousActive === null) localStorage.removeItem(PROFILE_KEY); else localStorage.setItem(PROFILE_KEY, previousActive); } catch {}
      console.error('Không thể lưu danh sách hồ sơ; dữ liệu trước đó được giữ nguyên nếu trình duyệt cho phép.', error);
      return false;
    }
  }

  const DAY = 86_400_000;
  const $ = (id) => document.getElementById(id);
  const defaultState = {
    version: 8,
    schemaVersion: 8,
    startedAt: null,
    placement: null,
    diag: null,
    completed: [],
    mistakes: [],
    reviews: [],
    stats: { attempts: 0, correct: 0 },
    skillStats: {},
    ankiSession: null,
    theme: 'dark',
    lessonProgress: {},
    activeLesson: null,
    activeStep: 0,
    lessonSession: null,
    diagnosticSession: null,
    studyDays: [],
    streak: 0
  };

  let statePersistenceBlocked = false;
  let stateStorageIssue = '';
  let state = loadState();
  let diagnostic = [];
  let lessons = [];
  let roadmap = [];
  let explanations = {};
  let curriculum = null;
  let contentManifest = null;
  let page = 'home';
  const revealedReviews = new Set();
  let reviewTopicFilter = null;
  const reviewAnswerOrders = new Map();

  function migrateLessonStep(step, oldVersion) {
    if (oldVersion >= 6) return Math.max(0, Math.min(5, step));
    return ([0, 2, 3, 5][Math.max(0, Math.min(3, step))] ?? 0);
  }

  function loadState() {
    try {
      const currentRead = dataSafety.readJSON(localStorage, storageKey());
      if (currentRead.status === 'unavailable' || currentRead.status === 'invalid') {
        throw new Error(currentRead.status === 'invalid' ? 'JSON tiến độ hiện tại bị lỗi cú pháp.' : 'Trình duyệt không cho phép đọc localStorage.');
      }
      let raw = currentRead.status === 'ok' ? currentRead.value : null;
      if (currentRead.status === 'missing' && (!profiles.length || learnerProfile.id === profiles[0]?.id)) {
        const legacyRead = dataSafety.readJSON(localStorage, 'deutschCoach90');
        if (legacyRead.status === 'invalid' || legacyRead.status === 'unavailable') {
          throw new Error('Không thể đọc bản tiến độ cũ deutschCoach90; dữ liệu gốc được giữ nguyên.');
        }
        if (legacyRead.status === 'ok') raw = legacyRead.value;
      }
      if (raw === null) return structuredClone(defaultState);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.completed) || !Array.isArray(raw.reviews)) {
        throw new Error('Cấu trúc tiến độ không hợp lệ; không ghi đè bằng hồ sơ rỗng.');
      }
      const migrated = { ...structuredClone(defaultState), ...raw };
      const oldVersion = Number(raw.version || raw.schemaVersion || 4);
      migrated.version = 8;
      migrated.schemaVersion = 8;
      migrated.phase2 = raw.phase2 && typeof raw.phase2 === 'object' ? raw.phase2 : { reading: null, writing: [] };
      migrated.completedLessonIds = Array.isArray(raw.completedLessonIds) ? raw.completedLessonIds : [];
      migrated.activeLessonId = typeof raw.activeLessonId === 'string' ? raw.activeLessonId : null;
      migrated.stats = raw.stats && typeof raw.stats === 'object' ? { ...defaultState.stats, ...raw.stats } : { ...defaultState.stats };
      migrated.skillStats = raw.skillStats && typeof raw.skillStats === 'object' && !Array.isArray(raw.skillStats) ? raw.skillStats : {};
      migrated.ankiSession = raw.ankiSession && typeof raw.ankiSession === 'object' ? raw.ankiSession : null;
      migrated.completed = raw.completed;
      migrated.mistakes = Array.isArray(raw.mistakes) ? raw.mistakes : [];
      migrated.reviews = raw.reviews.map((item) => ({
        ...item,
        prompt: item.prompt || item.title || 'Ôn lại nội dung đã học',
        answer: item.answer || item.detail || 'Hãy xem lại phần ghi chú lỗi cũ.',
        explanation: item.explanation || item.detail || '',
        type: item.type || 'legacy',
        step: Number.isFinite(item.step) ? Math.max(0, Math.min(3, item.step)) : 0,
        due: Number.isFinite(item.due) ? item.due : Date.now(),
        skillTag: item.skillTag || window.DeutschCoachEngine.normalizeSkillTag(item.topicTag || item.type || 'allgemein')
      }));
      migrated.studyDays = Array.isArray(raw.studyDays) ? raw.studyDays : [];
      migrated.lessonProgress = raw.lessonProgress && typeof raw.lessonProgress === 'object' ? raw.lessonProgress : {};
      migrated.activeStep = Number.isInteger(raw.activeStep) ? raw.activeStep : 0;
      if (raw.lessonSession && typeof raw.lessonSession === 'object') {
        migrated.lessonSession = {
          lessonIndex: Number.isInteger(raw.lessonSession.lessonIndex) ? raw.lessonSession.lessonIndex : raw.activeLesson,
          lessonId: typeof raw.lessonSession.lessonId === 'string' ? raw.lessonSession.lessonId : raw.activeLessonId || null,
          step: migrateLessonStep(Number.isInteger(raw.lessonSession.step) ? raw.lessonSession.step : migrated.activeStep, oldVersion),
          answers: raw.lessonSession.answers && typeof raw.lessonSession.answers === 'object' ? raw.lessonSession.answers : {},
          order: raw.lessonSession.order && typeof raw.lessonSession.order === 'object' ? raw.lessonSession.order : {},
          readingAnswers: raw.lessonSession.readingAnswers || {},
          buildDrafts: raw.lessonSession.buildDrafts || {},
          writingDrafts: raw.lessonSession.writingDrafts || (raw.lessonSession.writeDraft ? [raw.lessonSession.writeDraft] : []),
          writingChecked: raw.lessonSession.writingChecked || (raw.lessonSession.writeChecked ? [true] : [])
        };
      } else {
        migrated.lessonSession = Number.isInteger(raw.activeLesson) ? {
          lessonIndex: raw.activeLesson, step: migrateLessonStep(migrated.activeStep, oldVersion),
          answers: {}, order: {}, readingAnswers: {}, buildDrafts: {}, writingDrafts: [], writingChecked: []
        } : null;
      }
      if (raw.diagnosticSession && typeof raw.diagnosticSession === 'object') {
        migrated.diagnosticSession = {
          active: Boolean(raw.diagnosticSession.active),
          index: Number.isInteger(raw.diagnosticSession.index) ? raw.diagnosticSession.index : 0,
          answers: raw.diagnosticSession.answers && typeof raw.diagnosticSession.answers === 'object' ? raw.diagnosticSession.answers : {},
          order: raw.diagnosticSession.order && typeof raw.diagnosticSession.order === 'object' ? raw.diagnosticSession.order : {}
        };
      } else migrated.diagnosticSession = null;
      return migrated;
    } catch (error) {
      statePersistenceBlocked = true;
      stateStorageIssue = error?.message || 'Không thể đọc tiến độ cũ.';
      console.error('Đã khóa thao tác ghi để bảo vệ dữ liệu tiến độ.', error);
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    if (statePersistenceBlocked) return false;
    try {
      state.version = 8;
      state.schemaVersion = 8;
      state.phase2 = state.phase2 && typeof state.phase2 === 'object' ? state.phase2 : { reading: null, writing: [] };
      state.skillStats = state.skillStats && typeof state.skillStats === 'object' ? state.skillStats : {};
      state.completedLessonIds = [...new Set([...(state.completedLessonIds || []), ...state.completed.map((index) => lessons[index]?.id).filter(Boolean)])];
      if (state.lessonSession) {
        state.lessonSession.lessonId = state.lessonSession.lessonId || lessons[state.lessonSession.lessonIndex]?.id || null;
        state.activeLessonId = state.lessonSession.lessonId;
        state.activeLesson = state.lessonSession.lessonIndex;
        state.activeStep = state.lessonSession.step;
      } else state.activeLessonId = null;
      const result = dataSafety.writeJSON(localStorage, storageKey(), state);
      if (!result.ok) {
        statePersistenceBlocked = true;
        stateStorageIssue = 'Trình duyệt không thể ghi dữ liệu (có thể do hết dung lượng hoặc quyền truy cập).';
        return false;
      }
      return true;
    } catch (error) {
      statePersistenceBlocked = true;
      stateStorageIssue = error?.message || 'Không thể lưu dữ liệu học tập.';
      console.error('Đã khóa thao tác ghi để bảo vệ dữ liệu tiến độ.', error);
      return false;
    }
  }

  // Persist the active learner's exact lesson/diagnostic state when the tab is hidden or closed.
  window.addEventListener('pagehide', saveState);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveState(); });

  function localDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function calculateStreak() {
    const days = new Set(state.studyDays || []);
    let cursor = new Date();
    let streak = 0;
    if (!days.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(localDateKey(cursor)) && streak < 3650) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function markStudyDay() {
    const today = localDateKey();
    state.studyDays = Array.isArray(state.studyDays) ? state.studyDays : [];
    if (!state.studyDays.includes(today)) state.studyDays.push(today);
    state.studyDays.sort();
    state.streak = calculateStreak();
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function shuffleIndices(length) {
    const values = Array.from({ length }, (_, index) => index);
    for (let i = values.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }

  function getOrder(orderObject, key, length) {
    const existing = orderObject[key];
    const valid = Array.isArray(existing) && existing.length === length &&
      new Set(existing).size === length && existing.every((n) => Number.isInteger(n) && n >= 0 && n < length);
    if (valid) return existing;
    orderObject[key] = shuffleIndices(length);
    saveState();
    return orderObject[key];
  }

  function normalizedAnswer(value) {
    return String(value ?? '').trim().toLowerCase()
      .replace(/[.,!?;:]/g, '')
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/\s+/g, ' ');
  }

  function nounSet() {
    const words = new Set(['Deutsch', 'Jahre', 'Studenten', 'Studentinnen', 'Kaffee', 'Tennis']);
    for (const lesson of lessons) {
      const expectedTexts = [...(lesson.writing || []).map((item) => item.model || ''), lesson.write?.[1] || ''];
      for (const text of expectedTexts) {
        const expected = String(text).match(/[\p{L}ÄÖÜäöüß]+/gu) || [];
        expected.slice(1).forEach((word) => words.add(word[0].toLocaleUpperCase('de-DE') + word.slice(1)));
      }
      for (const word of lesson.words || []) {
        if (['der', 'die', 'das'].includes(word[0]) && word[1]) {
          words.add(word[1]);
          const plural = String(word[2] || '').replace(/^(der|die|das)\s+/i, '').trim();
          if (plural) words.add(plural);
        }
      }
    }
    return words;
  }

  const properNouns = new Set(['Vietnam', 'Berlin', 'Hanoi', 'Linh', 'Minh', 'Hoa', 'Japan', 'Deutschland']);

  function capitalizationIssues(actual, expected) {
    const knownNouns = nounSet();
    const actualTokens = String(actual).match(/[\p{L}ÄÖÜäöüß]+/gu) || [];
    const expectedTokens = String(expected).match(/[\p{L}ÄÖÜäöüß]+/gu) || [];
    const issues = [];
    expectedTokens.forEach((expectedWord, index) => {
      const canonical = expectedWord[0].toLocaleUpperCase('de-DE') + expectedWord.slice(1);
      if (!knownNouns.has(canonical)) return;
      if (properNouns.has(canonical)) return;
      const typed = actualTokens[index] || '';
      if (typed && typed.toLocaleLowerCase('de-DE') === canonical.toLocaleLowerCase('de-DE') && typed[0] !== typed[0].toLocaleUpperCase('de-DE')) {
        issues.push(canonical);
      }
    });
    return [...new Set(issues)];
  }

  function recordSkillResult(skillTag, isCorrect) {
    state.skillStats = state.skillStats && typeof state.skillStats === 'object' ? state.skillStats : {};
    window.DeutschCoachEngine.recordSkillResult(state.skillStats, skillTag, Boolean(isCorrect));
  }

  function addReview(item) {
    const engine = window.DeutschCoachEngine;
    const skillTag = item.skillTag ? engine.normalizeSkillTag(item.skillTag) : engine.normalizeSkillTag(item.topicTag || item.type || 'allgemein');
    const topicTag = item.topicTag || engine.skillLabel(skillTag);
    const existing = state.reviews.find((review) => review.id === item.id);
    if (existing) {
      Object.assign(existing, {
        type: item.type || existing.type || 'question', skillTag, topicTag,
        prompt: item.prompt || item.title || existing.prompt || 'Ôn tập',
        answer: item.answer || existing.answer || '',
        explanation: item.explanation || existing.explanation || '',
        plural: item.plural || existing.plural || ''
      });
      if (item.resetSchedule) {
        existing.step = 0;
        existing.due = Date.now() + DAY;
        existing.lapses = Math.max(0, Number(existing.lapses) || 0) + 1;
        existing.wrongCount = Math.max(0, Number(existing.wrongCount) || 0) + 1;
      }
      return existing;
    }
    const record = {
      id: item.id, type: item.type || 'question', skillTag, topicTag,
      prompt: item.prompt || item.title || 'Ôn tập', answer: item.answer || '',
      explanation: item.explanation || '', plural: item.plural || '',
      step: Number.isFinite(item.step) ? Math.max(0, Math.min(3, item.step)) : 0,
      due: Number.isFinite(item.due) ? item.due : Date.now() + DAY,
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
      lapses: Math.max(0, Number(item.lapses) || 0), wrongCount: Math.max(0, Number(item.wrongCount) || 0)
    };
    state.reviews.push(record);
    return record;
  }

  function addMistake(id, prompt, answer, explanation, type = 'question', rawSkillTag = 'allgemein') {
    const skillTag = window.DeutschCoachEngine.normalizeSkillTag(rawSkillTag, prompt);
    const topicTag = window.DeutschCoachEngine.skillLabel(skillTag);
    const existing = state.mistakes.find((item) => item.id === id);
    if (existing) {
      existing.occurrences = Math.max(1, Number(existing.occurrences) || 1) + 1;
      existing.lastAt = Date.now();
      existing.skillTag = skillTag;
      existing.topicTag = topicTag;
    } else {
      state.mistakes.push({ id, title: prompt, detail: explanation, type, skillTag, topicTag, occurrences: 1, at: Date.now(), lastAt: Date.now() });
    }
    addReview({ id, prompt, answer, explanation, type, skillTag, topicTag, resetSchedule: true });
    recordSkillResult(skillTag, false);
    saveState();
    renderHome();
  }

  function setPage(nextPage) {
    if (page === 'practice' && nextPage !== 'practice' && typeof window.stopPhase2Timer === 'function') window.stopPhase2Timer();
    page = nextPage;
    ['home', 'diagnostic', 'plan', 'lesson', 'review', 'vocabulary', 'practice', 'data'].forEach((name) => {
      const section = $(`${name}Page`);
      if (section) section.classList.toggle('hide', name !== nextPage);
    });
    document.querySelectorAll('.tab').forEach((button) => button.classList.toggle('active', button.dataset.page === nextPage));

    // Render from durable state whenever a section is revisited. This prevents blank question panes.
    if (nextPage === 'home') renderHome();
    if (nextPage === 'diagnostic') {
      if (!state.diagnosticSession || !state.diagnosticSession.active) startDiagnostic(true);
      else renderDiagnostic();
    }
    if (nextPage === 'plan') renderPlan();
    if (nextPage === 'lesson' && state.lessonSession) renderLesson();
    if (nextPage === 'review') renderReviews();
    if (nextPage === 'vocabulary' && typeof window.renderAnkiPage === 'function') window.renderAnkiPage();
    if (nextPage === 'practice' && typeof window.renderPhase2 === 'function') window.renderPhase2();
  }

  function renderHome() {
    const placement = state.placement;
    const greeting = $('welcomeGreeting');
    const nameInput = $('profileName');
    const identity = $('profileIdentity');
    if (greeting) greeting.textContent = learnerProfile.name ? `Chào mừng trở lại, ${learnerProfile.name}!` : 'Chào mừng bạn đến với Deutsch Coach!';
    if (nameInput && document.activeElement !== nameInput) nameInput.value = learnerProfile.name || '';
    if (nameInput) nameInput.classList.toggle('hide', Boolean(learnerProfile.name));
    const saveButton = $('saveProfile');
    if (saveButton) saveButton.classList.toggle('hide', Boolean(learnerProfile.name));
    if (identity) identity.textContent = learnerProfile.name ? `Hồ sơ cục bộ · ${profiles.length} hồ sơ trên thiết bị` : 'Tên hồ sơ chỉ lưu trên thiết bị này.';
    const diagnosticTab = document.querySelectorAll('[data-page="diagnostic"]')[0];
    if ($('startDiag')) $('startDiag').classList.toggle('hide', Boolean(placement));
    if (diagnosticTab) diagnosticTab.classList.toggle('hide', Boolean(placement));
    const studyCount = (state.studyDays || []).length;
    $('levelPill').textContent = placement ? `Ước lượng ${placement.level} · ${placement.score}/${diagnostic.length}` : 'Chưa kiểm tra đầu vào';
    $('dayStat').textContent = String(studyCount);
    const vocabularyCount = new Set(state.reviews.filter((item) => item.type === 'vocabulary').map((item) => item.id)).size;
    $('vocabStat').textContent = String(vocabularyCount);
    $('lessonStat').textContent = state.completed.length;
    $('reviewStat').textContent = state.reviews.filter((item) => item.due <= Date.now()).length;
    $('mainProgress').style.width = `${Math.min(100, state.completed.length / lessons.length * 100)}%`;
    $('progressText').textContent = placement
      ? `Điểm xuất phát: ${placement.level}. ${placement.advice} · Chuỗi học hiện tại: ${state.streak || 0} ngày.`
      : 'Làm bài kiểm tra đầu vào để hệ thống xây dựng lộ trình.';
    if (statePersistenceBlocked) $('progressText').textContent = 'CẢNH BÁO BẢO VỆ DỮ LIỆU: ' + stateStorageIssue + ' Ứng dụng đã tạm khóa ghi tiến độ để không ghi đè bản gốc.';
    const resume = state.lessonSession && !state.completed.includes(state.lessonSession.lessonIndex);
    const next = nextLesson();
    $('nextLesson').textContent = resume
      ? `Đang học tiếp: ${lessons[state.lessonSession.lessonIndex]?.title || 'Bài học'} · Bước ${(state.lessonSession.step || 0) + 1}/6`
      : next ? `${next.title} · ${next.topic} · ${next.goal}` : 'Bạn đã hoàn thành các bài hiện có. Có thể mở bài bất kỳ trong danh sách.';
    $('nextTag').textContent = resume ? 'Có bài đang học' : placement ? 'Đề xuất tự động' : 'Chờ đánh giá';
    $('startNext').disabled = !placement && !resume;
    $('startNext').textContent = resume ? 'Tiếp tục bài đang học →' : 'Bắt đầu bài tiếp theo →';
  }

  function placementTrack(placement) {
    if (!placement) return null;
    const pct = placement.score / diagnostic.length;
    if (pct < 0.28) return { level: 'A0', band: 'Nền tảng A0', description: 'Cần xây nền từ vựng, cấu trúc câu và giao tiếp thiết yếu.' };
    if (pct < 0.50) return { level: 'A1', band: 'A1 củng cố', description: 'Đã có một phần nền tảng; cần vá lỗ hổng A1 trước khi tăng độ khó.' };
    if (pct < 0.70) return { level: 'A2', band: 'A2 chuyển tiếp', description: 'Có thể học theo tình huống A2, đồng thời ôn có mục tiêu các điểm A1 còn yếu.' };
    if (pct < 0.86) return { level: 'B1', band: 'B1 phát triển', description: 'Có nền tảng khá; ưu tiên diễn đạt, đọc hiểu và ngữ pháp ở mức B1.' };
    return { level: 'B2', band: 'B2 nâng cao', description: 'Kết quả cho thấy nền tảng vững; có thể bắt đầu B2 nhưng cần xác nhận thêm bằng bài đánh giá chuyên sâu.' };
  }

  function nextLesson() {
    if (!lessons.length) return null;
    const incomplete = lessons.map((lesson, index) => ({ lesson, index })).filter(({ index }) => !state.completed.includes(index));
    if (!incomplete.length) return null;
    const placement = state.placement;
    const diagnosedWeaknesses = window.DeutschCoachEngine.diagnoseWeaknesses(state.skillStats || {}, 5, 2);
    if (!placement && !diagnosedWeaknesses.length) return incomplete[0].lesson;
    const track = placementTrack(placement) || { level: 'A1' };
    const domainTopics = {
      vocab: ['Sich vorstellen', 'Zahlen', 'Wortschatz', 'Vokabel', 'Wortbildung'],
      wortschatz: ['Wortschatz', 'Vokabel', 'Einkaufen', 'Alltag'],
      artikel: ['Artikel', 'Nomen', 'Possessiv', 'Familie'],
      plural: ['Plural', 'Nomen', 'Artikel'],
      kasus: ['Kasus', 'Akkusativ', 'Dativ', 'Genitiv', 'Präposition', 'Possessiv'],
      negation: ['Negation', 'nicht', 'kein'],
      verbposition: ['Satzbau', 'Wortstellung', 'Nebensatz', 'Hauptsatz'],
      verben: ['Verben', 'Konjugation', 'Präsens'],
      modalverben: ['Modalverben', 'Fähigkeiten', 'Pflichten'],
      praeposition: ['Präposition', 'Wegbeschreibung', 'Orte'],
      fragesaetze: ['Fragen', 'Fragesätze', 'Kommunikation'],
      perfekt: ['Perfekt', 'Vergangenheit', 'Erlebnisse'],
      lesen: ['Lesen', 'Nachrichten', 'Medien'],
      hoeren: ['Hören', 'Gespräch', 'Alltag'],
      schreiben: ['Schreiben', 'E-Mail', 'Texte'],
      verb: ['Verben im Präsens', 'Modalverben', 'Perfekt', 'Zeitformen'],
      article: ['Artikel', 'Nomen', 'Plural', 'der–die–das'],
      plural: ['Artikel', 'Nomen', 'Plural', 'der–die–das'],
      question: ['Fragen', 'Fragesätze', 'Kommunikation'],
      case: ['Kasus', 'Akkusativ', 'Dativ', 'Präposition', 'Possessiv'],
      preposition: ['Präposition', 'Wegbeschreibung', 'Orte'],
      time: ['Uhrzeit', 'Termine', 'Zeit'],
      past: ['Perfekt', 'Vergangenheit', 'Erlebnisse'],
      modal: ['Modalverben', 'Fähigkeiten', 'Pflichten'],
      syntax: ['Satzbau', 'Nebensatz', 'Wortstellung'],
      reading: ['Lesen', 'Nachrichten', 'Medien'],
      listening: ['Hören', 'Alltag', 'Gespräch']
    };
    const preferredTags = diagnosedWeaknesses.map((item) => item.tag);
    if (placement?.weakest) preferredTags.push(window.DeutschCoachEngine.normalizeSkillTag(placement.weakest));
    const preferredTopics = [...new Set(preferredTags.flatMap((tag) => domainTopics[tag] || domainTopics[placement?.weakest] || []))];
    const matchesWeakness = ({ lesson }) => {
      const searchable = [lesson.topic, lesson.title, lesson.goal, ...(lesson.skills || [])].join(' ').toLocaleLowerCase();
      return preferredTopics.some((term) => searchable.includes(term.toLocaleLowerCase()));
    };
    // A diagnosed weak foundation topic outranks the nominal CEFR band. This avoids sending
    // learners to a generic first lesson or skipping the exact A1 gap just because their total score is high.
    const weakCandidates = incomplete.filter(matchesWeakness);
    if (weakCandidates.length) {
      const atOrBelowPlacement = weakCandidates.filter(({ lesson }) => {
        const rank = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5 }[String(lesson.level || '').replace('+', '')] || 1;
        const target = { A0: 1, A1: 1, A2: 2, B1: 3, B2: 4, C1: 5 }[track.level] || 1;
        return rank <= target;
      });
      return (atOrBelowPlacement[0] || weakCandidates[0]).lesson;
    }
    const rank = { A0: 0, A1: 1, A2: 2, B1: 3, B2: 4, C1: 5 };
    const target = rank[track.level] || 1;
    const candidates = incomplete.filter(({ lesson }) => (rank[String(lesson.level || '').replace('+', '')] || 1) <= target + 1);
    return (candidates[0] || incomplete[0]).lesson;
  }

  function startDiagnostic(resume = false) {
    if (!resume || !state.diagnosticSession || !state.diagnosticSession.active) {
      state.diagnosticSession = { active: true, index: 0, answers: {}, order: {} };
      saveState();
    }
    page = 'diagnostic';
    setPage('diagnostic');
  }

  function renderDiagnostic() {
    const session = state.diagnosticSession;
    if (!session || !session.active) return;
    const index = Math.max(0, Math.min(diagnostic.length - 1, session.index || 0));
    session.index = index;
    const question = diagnostic[index];
    const selected = session.answers[index];
    const answered = selected !== undefined;
    const unknown = selected === -1;
    const correct = answered && !unknown && selected === question[2];
    const order = getOrder(session.order, index, question[1].length);
    $('diagCounter').textContent = `Câu ${index + 1}/${diagnostic.length}`;
    $('diagProgress').style.width = `${((index + 1) / diagnostic.length) * 100}%`;
    $('diagArea').innerHTML = `<div class="card">
      <div class="pill">${esc(question[4])}</div>
      <h3>${esc(question[0])}</h3>
      ${question[5] ? `<button class="btn small mb-8" data-diagnostic-audio="${esc(question[5])}">🔊 Nghe câu tiếng Đức</button>` : ''}
      <div class="options">${order.map((originalIndex, displayIndex) => `<button class="option ${answered && originalIndex === question[2] ? 'correct' : ''} ${answered && selected === originalIndex && !correct ? 'wrong' : ''}" data-i="${originalIndex}" ${answered ? 'disabled' : ''}><b>${displayIndex + 1}.</b> ${esc(question[1][originalIndex])}</button>`).join('')}
      <button class="option ${unknown ? 'soft' : ''}" data-i="-1" ${answered ? 'disabled' : ''}><b>?</b> Chưa biết</button></div>
      ${answered ? `<div class="feedback ${correct ? 'good' : unknown ? 'unknown' : 'bad'}" aria-live="polite"><b>${correct ? 'Chính xác!' : unknown ? 'Đã ghi nhận: bạn chưa biết câu này.' : 'Chưa chính xác.'}</b><p>${esc(question[3])}</p><p><b>Đáp án:</b> ${esc(question[1][question[2]])}</p></div>` : ''}
    </div>`;
    $('diagArea').querySelectorAll('[data-i]').forEach((button) => {
      button.onclick = () => {
        if (session.answers[index] !== undefined) return;
        session.answers[index] = Number(button.dataset.i);
        saveState();
        renderDiagnostic();
      };
    });
    $('diagArea').querySelectorAll('[data-diagnostic-audio]').forEach((button) => button.onclick = () => speak(button.dataset.diagnosticAudio));
    $('diagBack').disabled = index === 0;
    $('diagNext').disabled = !answered;
    $('diagNext').textContent = index === diagnostic.length - 1 ? 'Xem kết quả →' : 'Tiếp theo →';
  }

  function finishDiagnostic() {
    const session = state.diagnosticSession;
    if (!session) return;
    let score = 0;
    let known = 0;
    const domains = {};
    diagnostic.forEach((question, index) => {
      const domain = question[4];
      domains[domain] ||= { right: 0, total: 0, unknown: 0 };
      domains[domain].total += 1;
      const answer = session.answers[index];
      if (answer === question[2]) {
        score += 1;
        known += 1;
        domains[domain].right += 1;
      } else if (answer === -1) {
        domains[domain].unknown += 1;
      } else {
        known += 1;
      }
      addReview({
        id: `diagnostic-${index}`,
        prompt: question[0],
        answer: question[1][question[2]],
        explanation: question[3],
        type: 'question', skillTag: window.DeutschCoachEngine.normalizeSkillTag(question[4] || 'grammar'), topicTag: window.DeutschCoachEngine.skillLabel(window.DeutschCoachEngine.normalizeSkillTag(question[4] || 'grammar')), step: 0, due: answer === question[2] ? Date.now() + 3 * DAY : Date.now(), resetSchedule: answer !== question[2]
      });
    });
    const pct = score / diagnostic.length;
    diagnostic.forEach((question, index) => recordSkillResult(question[4] || 'allgemein', session.answers[index] === question[2]));
    const weakest = Object.entries(domains).sort((a, b) => (a[1].right / a[1].total) - (b[1].right / b[1].total))[0]?.[0] || 'vocab';
    const track = placementTrack({ score });
    const level = track.band;
    const weakestRate = domains[weakest].right / domains[weakest].total;
    const advice = `Lộ trình ${track.band}: ${track.description} Nhóm cần ưu tiên: ${weakest} (${domains[weakest].right}/${domains[weakest].total} đúng). Bài tiếp theo sẽ được chọn theo trình độ và điểm yếu này, không bắt buộc đi tuần tự từ bài chào hỏi.`;
    state.placement = { score, level, recommendedLevel: track.level, track: track.band, domains, weakest, weakestRate, advice, known, unknown: diagnostic.length - known, confidence: known / diagnostic.length, at: Date.now() };
    state.startedAt ||= Date.now();
    state.diag = { answers: { ...session.answers }, at: Date.now() };
    state.diagnosticSession.active = false;
    saveState();
    renderDiagnosticResult();
    renderHome();
    setPage('home');
  }

  function renderDiagnosticResult() {
    const placement = state.placement;
    if (!placement) return;
    $('diagArea').innerHTML = `<div class="feedback ${placement.score / diagnostic.length >= .55 ? 'good' : 'unknown'}">
      <h3>Kết quả đầu vào: ${placement.level}</h3>
      <p><b>${placement.score}/${diagnostic.length}</b> câu đúng · ${Math.round(placement.score / diagnostic.length * 100)}% · ${placement.known} câu đã trả lời.</p>
      <p>${esc(placement.advice)}</p>
    </div>`;
    $('diagCounter').textContent = 'Đã hoàn thành';
    $('diagProgress').style.width = '100%';
    $('diagNext').disabled = true;
    $('diagNext').textContent = 'Đã chấm điểm';
  }

  function renderPlan() {
    const summary = contentManifest?.levels || {};
    $('planSummary').innerHTML = `${state.placement
      ? `<div class="notice small"><b>Điểm xuất phát tham khảo: ${esc(state.placement.level)} (${state.placement.score}/${diagnostic.length})</b><br>${esc(state.placement.advice)} Bài học đã có có thể mở tự do; các chủ đề còn lại hiển thị là khung nội dung, chưa phải bài hoàn chỉnh.</div>`
      : '<div class="notice small">Chưa có kết quả đầu vào. Bạn vẫn có thể mở mọi bài đã biên soạn đầy đủ. Các mục “khung” chưa thể học như một bài hoàn chỉnh.</div>'}
      <p class="small muted">Khoá học hiện có ${lessons.length} mô-đun đầy đủ, bao phủ ${Object.values(summary).reduce((n, x) => n + (x.fullTopics || 0), 0)} chủ đề trong khung 56 chủ đề A1–C1. Các mức B1 trở lên có đọc hiểu, bài viết dài hơn và hỗ trợ tiếng Anh.</p>`;
    $('weeks').innerHTML = `<div class="wordcard"><b>Khung tiến độ A1–C1</b><p class="small muted">A1: 18 chủ đề · A2: 10 · B1: 10 · B2: 10 · C1: 8. Đây là khung biên soạn riêng tham chiếu CEFR, không phải chương trình chứng chỉ chính thức.</p></div>`;
    const levelsHtml = Object.entries(curriculum?.levels || {}).map(([level, data]) => {
      const fullCount = (data.bai || []).filter((topic) => lessons.some((lesson) => lesson.id === topic[0])).length;
      const rows = (data.bai || []).map((topic) => {
        const index = lessons.findIndex((lesson) => lesson.id === topic[0]);
        const full = index >= 0;
        const complete = full && state.completed.includes(index);
        const active = full && state.lessonSession?.lessonIndex === index;
        const label = full ? (complete ? 'Đã hoàn thành' : active ? `Đang học · bước ${state.lessonSession.step + 1}/6` : 'Bài đầy đủ') : 'Khung – chưa soạn đủ';
        return `<div class="catalog-row ${full ? '' : 'outline-row'}"><div><b>${esc(topic[0])} · ${esc(topic[1])}</b><div class="small muted">${esc(topic[2])} · ${esc(topic[3])}</div><div class="small">${esc(topic[4])}<br><span class="muted">${esc(topic[5])}</span></div></div>${full ? `<button class="btn ${complete ? 'soft' : 'primary'}" data-open-lesson="${index}">${complete ? 'Ôn lại' : active ? 'Tiếp tục' : 'Mở bài'}</button>` : '<span class="pill">Khung</span>'}</div>`;
      }).join('');
      return `<details class="wordcard" ${level === 'A1' || level === 'A2' ? 'open' : ''}><summary><b>${level}</b> · ${fullCount}/${(data.bai || []).length} bài đầy đủ</summary><div class="catalog-level">${rows}</div></details>`;
    }).join('');
    const extra = lessons.map((lesson, index) => ({lesson,index})).filter(({lesson}) => !Object.values(curriculum?.levels || {}).some((lvl) => (lvl.bai || []).some((topic) => topic[0] === lesson.id)));
    const extraHtml = extra.length ? `<details class="wordcard"><summary><b>Bài bổ trợ A1</b> · ${extra.length} mô-đun</summary>${extra.map(({lesson,index}) => `<div class="catalog-row"><div><b>${esc(lesson.title)}</b><div class="small muted">${esc(lesson.goal)}</div></div><button class="btn" data-open-lesson="${index}">Mở bài</button></div>`).join('')}</details>` : '';
    $('lessonCatalog').innerHTML = `<h3>Danh sách chương trình A1–C1</h3><p class="small muted">Bài đầy đủ mở tự do. Chủ đề chỉ có khung sẽ được bổ sung theo từng đợt; không đánh dấu là bài hoàn chỉnh khi chưa có nội dung và bài tập.</p>${levelsHtml}${extraHtml}`;
    $('lessonCatalog').querySelectorAll('[data-open-lesson]').forEach((button) => button.onclick = () => startLesson(Number(button.dataset.openLesson)));
  }

  function startLesson(index) {
    if (!Number.isInteger(index) || index < 0 || index >= lessons.length) return;
    if (!state.lessonSession || state.lessonSession.lessonIndex !== index) {
      state.lessonSession = { lessonId: lessons[index].id, lessonIndex: index, step: 0, answers: {}, order: {}, readingAnswers: {}, buildDrafts: {}, writingDrafts: [], writingChecked: [] };
    }
    state.lessonSession.lessonId = lessons[index].id;
    state.activeLessonId = lessons[index].id;
    state.activeLesson = index;
    state.activeStep = state.lessonSession.step;
    saveState();
    page = 'lesson';
    setPage('lesson');
  }

  function currentLesson() {
    return state.lessonSession ? lessons[state.lessonSession.lessonIndex] : null;
  }

  function readingOptionVi(option, lesson, questionIndex) {
    const reading = lesson.reading || {};
    const optionText = String(option || '').trim();
    if (!optionText) return optionText;
    if (/^\\d+(?::\\d+)?$/.test(optionText) || /^[A-Z]$/.test(optionText)) return optionText;
    if (String(lesson.reading?.questions?.[questionIndex]?.[0] || '').includes('chủ điểm nào')) return questionIndex === 0 && optionText === (lesson.topic || '') ? lesson.title : optionText;
    const source = String(reading.text || '');
    const translation = typeof reading.translation === 'string' ? reading.translation : (reading.translation?.vi || '');
    const sourceSentences = source.match(/[^.!?]+[.!?]?/g) || [];
    const translatedSentences = translation.match(/[^.!?]+[.!?]?/g) || [];
    const index = sourceSentences.findIndex((sentence) => sentence.trim().toLocaleLowerCase() === optionText.toLocaleLowerCase() || sentence.toLocaleLowerCase().includes(optionText.toLocaleLowerCase()));
    if (index >= 0 && translatedSentences[index]) return translatedSentences[index].trim();
    if (/[äöüß]/i.test(optionText) || /\\b(der|die|das|ich|du|wir|sie|und|ist|sind|wird|wurde|haben|hat|kann|muss|eine|einen|einem)\\b/i.test(optionText)) return 'Thông tin này không được nêu trong bài đọc.';
    return optionText;
  }

  function uniqueReadingText(lesson) {
    const reading = lesson.reading;
    if (!reading?.text) return '';
    const patterns = (lesson.patterns || []).map((pattern) => String(Array.isArray(pattern) ? pattern[0] : pattern.de || '').trim()).filter(Boolean);
    const sentences = String(reading.text).match(/[^.!?]+[.!?]?/g) || [];
    return sentences.filter((sentence) => !patterns.some((pattern) => pattern.toLocaleLowerCase() === sentence.trim().toLocaleLowerCase())).join(' ').trim();
  }

  function renderLesson() {
    const session = state.lessonSession;
    const lesson = currentLesson();
    if (!lesson || !session) return;
    const step = Math.max(0, Math.min(5, session.step || 0));
    session.step = step;
    $('lessonName').textContent = lesson.title;
    $('lessonContext').textContent = `${lesson.topic} · ${lesson.goal}`;
    $('lessonStage').textContent = lesson.level;
    $('lessonProgress').style.width = `${((step + 1) / 6) * 100}%`;
    $('lessonPrev').disabled = step === 0;
    $('lessonNext').textContent = step === 5 ? 'Hoàn thành bài ✓' : 'Tiếp theo →';
    const content = $('lessonContent');

    if (step === 0) {
      content.innerHTML = '<h3>1. Hiểu nhanh mẫu câu</h3><p class="muted small">Mỗi mẫu có nghĩa tiếng Việt, giải thích cấu trúc và English support để nhìn rõ cách dùng.</p>' + lesson.patterns.map((pattern) => `<div class="wordcard"><h3>${esc(pattern[0])}</h3><b>${esc(pattern[1])}</b><p>${esc(pattern[2])}</p>${pattern[3] ? `<details class="small"><summary>English explanation</summary><p>${esc(pattern[3])}</p></details>` : ''}<button class="btn small" data-say="${esc(pattern[0])}">🔊 Nghe de-DE</button></div>`).join('');
    } else if (step === 1) {
      const dialogue = (lesson.dialogue || []).map((line) => `<div class="dialogue-line"><div class="small muted">${esc(line.speaker || 'Sprecher')}</div><b>${esc(line.de)}</b><p class="small muted">${esc(line.vi || '')}</p><button class="btn small" data-say="${esc(line.de)}">🔊 Nghe câu này</button></div>`).join('');
      const reading = lesson.reading ? (() => {
        const uniqueText = uniqueReadingText(lesson);
        const translationText = typeof lesson.reading.translation === 'string' ? lesson.reading.translation : (lesson.reading.translation?.vi || '');
        return `<div class="wordcard"><div class="row"><h3>${esc(lesson.reading.title || 'Lesetext')}</h3>${uniqueText ? `<button class="btn small" data-say="${esc(uniqueText)}">🔊 Nghe phần đọc mới</button>` : ''}</div>${uniqueText ? `<p class="reading-text">${esc(uniqueText)}</p>` : '<p class="small muted">Các mẫu câu của đoạn này đã được giới thiệu ở phần trên; chuyển thẳng sang câu hỏi vận dụng để tránh lặp nội dung.</p>'}<details><summary>Xem bản dịch tiếng Việt</summary><p>${esc(translationText)}</p></details><h4>Câu hỏi đọc hiểu</h4>${(lesson.reading.questions || []).map((q, i) => {
          const prompt = Array.isArray(q) ? q[0] : q.prompt;
          const options = Array.isArray(q) ? q[1] : q.options;
          const answerIndex = Array.isArray(q) ? q[2] : q.answerIndex;
          const explanation = Array.isArray(q) ? q[3] : q.explanation?.vi || '';
          const chosen = session.readingAnswers?.[i]; const answered = chosen !== undefined; const ok = answered && chosen === answerIndex;
          const displayOptions = prompt.includes('chủ điểm nào') ? [lesson.title, 'Thời tiết', 'Mua nhà'] : options.map((option) => readingOptionVi(option, lesson, i));
          return `<div class="wordcard"><b>${esc(prompt)}</b><div class="options mt-8">${displayOptions.map((opt, oi) => `<button class="option ${answered && oi === answerIndex ? 'correct' : ''} ${answered && chosen === oi && !ok ? 'wrong' : ''}" data-read-q="${i}" data-read-a="${oi}" ${answered ? 'disabled' : ''}>${oi+1}. ${esc(opt)}</button>`).join('')}</div>${answered ? `<div class="feedback ${ok?'good':'bad'} small">${esc(explanation)}</div>` : ''}</div>`;
        }).join('')}</div>`;
      })() : '';
      content.innerHTML = `<h3>2. Hội thoại và đọc hiểu</h3><p class="muted small">Dùng nút nghe để luyện nghe câu ngắn. Âm thanh được đọc bằng giọng Đức sẵn có của trình duyệt; chất lượng phụ thuộc thiết bị.</p><div class="wordcard"><h3>Dialog</h3>${dialogue || '<p class="muted">Bài này chưa có hội thoại riêng.</p>'}</div>${reading}`;
      content.querySelectorAll('[data-read-q][data-read-a]').forEach((button) => button.onclick = () => {
        const qi = Number(button.dataset.readQ); if (session.readingAnswers?.[qi] !== undefined) return;
        session.readingAnswers ||= {}; session.readingAnswers[qi] = Number(button.dataset.readA);
        const rawQuestion = lesson.reading.questions[qi];
        const expected = Array.isArray(rawQuestion) ? rawQuestion[2] : rawQuestion.answerIndex;
        const prompt = Array.isArray(rawQuestion) ? rawQuestion[0] : rawQuestion.prompt;
        const explanation = Array.isArray(rawQuestion) ? rawQuestion[3] : rawQuestion.explanation?.vi || '';
        const correct = session.readingAnswers[qi] === expected;
        if (correct) recordSkillResult('lesen', true);
        else addMistake(`lesson-${session.lessonId}-reading-${qi}`, prompt, Array.isArray(rawQuestion) ? rawQuestion[1][expected] : rawQuestion.options[expected], explanation || 'Hãy tìm câu chứa thông tin trong đoạn đọc.', 'question', 'lesen');
        saveState(); renderLesson();
      });
    } else if (step === 2) {
      content.innerHTML = '<h3>3. Từ vựng trong ngữ cảnh</h3><p class="muted small">Học danh từ cùng mạo từ và dạng số nhiều. English gloss giúp phân biệt sắc thái; emoji chỉ là dấu gợi nhớ.</p>' + lesson.words.map((word) => {
        const noun = ['der', 'die', 'das'].includes(word[0]);
        const headword = noun ? `${word[0]} ${word[1]}` : word[1] || word[0];
        const plural = noun && word[2] ? `<div class="small muted">Số nhiều: ${esc(word[2])}</div>` : '';
        return `<div class="vocab-card"><div class="vocab-emoji">${esc(word[5] || '🔹')}</div><div class="vocab-main"><b class="${noun ? word[0] : ''}">${esc(headword)}</b><div>${esc(word[3] || '')}</div>${plural}<div class="small muted">${esc(word[4] || '')}</div><button class="btn small" data-say="${esc(headword)}">🔊 Nghe</button></div></div>`;
      }).join('');
    } else if (step === 3) {
      renderLessonQuiz(content, lesson, session);
    } else if (step === 4) {
      renderSentenceBuild(content, lesson, session);
    } else {
      renderWriting(content, lesson, session);
    }
    content.querySelectorAll('[data-say]').forEach((button) => button.onclick = () => speak(button.dataset.say));
    saveState();
  }

  function renderLessonQuiz(content, lesson, session) {
    content.innerHTML = '<h3>4. Kiểm tra hiểu</h3><p class="muted small">Mỗi câu có thứ tự lựa chọn được lưu cố định. Đã chọn thì khóa đáp án; phím 1–4 dùng để chọn nhanh.</p>' + lesson.quiz.map((question, index) => {
      const selected = session.answers[index];
      const answered = selected !== undefined;
      const unknown = selected === -1;
      const correct = answered && !unknown && selected === question[2];
      const order = getOrder(session.order, index, question[1].length);
      const explanation = explanations[`lesson${session.lessonIndex}q${index}`] || {};
      return `<div class="wordcard"><b>${index + 1}. ${esc(question[0])}</b><div class="small muted">${esc(question[4] || 'grammar')}</div><div class="options mt-8">${order.map((originalIndex, displayIndex) => `<button class="option ${answered && originalIndex === question[2] ? 'correct' : ''} ${answered && selected === originalIndex && !correct ? 'wrong' : ''}" data-q="${index}" data-a="${originalIndex}" ${answered ? 'disabled' : ''}>${displayIndex + 1}. ${esc(question[1][originalIndex])}</button>`).join('')}<button class="option ${unknown ? 'soft' : ''}" data-q="${index}" data-a="-1" ${answered ? 'disabled' : ''}>? Chưa biết</button></div>
      ${answered ? `<div class="feedback small ${correct ? 'good' : unknown ? 'unknown' : 'bad'}" aria-live="polite"><b>${correct ? 'Chính xác!' : unknown ? 'Đã ghi nhận: bạn chưa biết câu này.' : 'Chưa đúng – cùng phân tích nhé.'}</b><p>${esc(question[3])}</p><p><b>Đáp án:</b> ${esc(question[1][question[2]])}</p><div class="actions"><button class="btn" data-explain="simple" data-q-explain="${index}">Giải thích ngắn</button><button class="btn" data-explain="example" data-q-explain="${index}">Ví dụ mới</button><button class="btn" data-explain="vi" data-q-explain="${index}">So sánh tiếng Việt</button><button class="btn" data-explain="en" data-q-explain="${index}">English</button></div><div id="explain-${index}" class="small" aria-live="polite"></div></div>` : ''}
      </div>`;
    }).join('');
    content.querySelectorAll('[data-q][data-a]').forEach((button) => button.onclick = () => {
      const qi = Number(button.dataset.q); if (session.answers[qi] !== undefined) return;
      const ai = Number(button.dataset.a); const question = lesson.quiz[qi]; session.answers[qi] = ai; saveState();
      if (ai !== question[2]) addMistake(`lesson-${session.lessonIndex}-q-${qi}`, question[0], question[1][question[2]], question[3], 'question', question[4] || lesson.topic || lesson.title);
      else { recordSkillResult(question[4] || lesson.topic || lesson.title, true); state.stats.correct = (state.stats.correct || 0) + 1; saveState(); }
      renderLesson();
    });
    content.querySelectorAll('[data-q-explain]').forEach((button) => button.onclick = () => {
      const qi = Number(button.dataset.qExplain); const copy = explanations[`lesson${session.lessonIndex}q${qi}`] || {};
      $(`explain-${qi}`).textContent = copy[button.dataset.explain] || 'Chưa có phần giải thích ở ngôn ngữ này.';
    });
  }

  function renderSentenceBuild(content, lesson, session) {
    session.buildDrafts ||= {};
    session.buildChecked ||= {};
    content.innerHTML = '<h3>5. Ghép câu</h3><p class="muted small">Chạm/click từ theo thứ tự để ghép câu, sau đó kiểm tra. Có thể xóa và làm lại.</p>' + (lesson.build || []).map((task, index) => {
      const current = session.buildDrafts[index] || [];
      return `<div class="wordcard"><b>${index + 1}. ${esc(task.prompt)}</b><p class="small muted">${esc(task.vi || '')}</p><div class="build-answer">${esc(current.join(' ')) || '<span class="muted">Chọn các từ bên dưới…</span>'}</div><div class="actions">${task.tokens.map((token, ti) => `<button class="btn small" data-build-token="${index}" data-token-index="${ti}" ${current.length > ti && current[ti] === token ? 'disabled' : ''}>${esc(token)}</button>`).join('')}</div><div class="actions mt-8"><button class="btn" data-build-clear="${index}">Xóa</button><button class="btn primary" data-build-check="${index}">Kiểm tra</button></div><div id="build-feedback-${index}" class="small" aria-live="polite"></div></div>`;
    }).join('') + `<div class="notice small">Mẹo: trong tiếng Đức, vị trí động từ chia là chìa khóa. Với mệnh đề phụ, động từ thường về cuối.</div>`;
    content.querySelectorAll('[data-build-token]').forEach((button) => button.onclick = () => {
      const i = Number(button.dataset.buildToken), t = Number(button.dataset.tokenIndex), task = lesson.build[i];
      session.buildDrafts[i] ||= []; if (session.buildDrafts[i].length >= task.tokens.length) return;
      session.buildDrafts[i].push(task.tokens[t]); delete session.buildChecked[i]; saveState(); renderLesson();
    });
    content.querySelectorAll('[data-build-clear]').forEach((button) => button.onclick = () => { delete session.buildDrafts[button.dataset.buildClear]; delete session.buildChecked[button.dataset.buildClear]; saveState(); renderLesson(); });
    content.querySelectorAll('[data-build-check]').forEach((button) => button.onclick = () => {
      const i = Number(button.dataset.buildCheck), task = lesson.build[i]; const actual = (session.buildDrafts[i] || []).join(' ');
      const expected = task.answer; const ok = normalizedAnswer(actual) === normalizedAnswer(expected);
      if (session.buildChecked[i] === normalizedAnswer(actual)) return;
      session.buildChecked[i] = normalizedAnswer(actual);
      $(`build-feedback-${i}`).innerHTML = ok ? '<div class="feedback good">✓ Trật tự từ chính xác.</div>' : `<div class="feedback bad">Chưa đúng. Câu tham khảo: <b>${esc(expected)}</b></div>`;
      if (!ok) addMistake(`build-${session.lessonSession.lessonIndex}-${i}`, task.prompt, expected, task.vi || 'Kiểm tra lại trật tự từ.', 'writing', 'verbposition');
      else recordSkillResult('verbposition', true);
    });
  }

  function renderWriting(content, lesson, session) {
    const tasks = lesson.writing || (lesson.write ? [{prompt:lesson.write[0],model:lesson.write[1],accepted:lesson.write[2],focus:'Viết đúng trật tự từ và chia động từ.'}] : []);
    session.writingDrafts ||= [];
    session.writingChecked ||= [];
    content.innerHTML = `<h3>6. Tự viết và tổng kết</h3><p class="muted small">Viết câu theo ý nghĩa tiếng Việt. Bộ chấm ngoại tuyến đối chiếu các đáp án khai báo; câu diễn đạt đúng theo cách khác có thể cần người dạy kiểm tra.</p>${tasks.map((task,i) => `<div class="wordcard"><b>${i+1}. ${esc(task.prompt)}</b><textarea class="input mt-8" rows="2" data-writing-draft="${i}" placeholder="Viết câu tiếng Đức…">${esc(session.writingDrafts[i] || '')}</textarea><p class="small muted">${esc(task.focus || '')}</p><div class="actions"><button class="btn primary" data-writing-check="${i}">Kiểm tra</button><button class="btn" data-writing-model="${i}">Xem đáp án mẫu</button></div><div id="writing-feedback-${i}" aria-live="polite"></div></div>`).join('')}<div class="notice"><b>Tóm tắt bài học</b><p>${esc(lesson.summary || 'Ôn lại mẫu câu, từ vựng và tự đặt một ví dụ mới.')}</p></div>`;
    content.querySelectorAll('[data-writing-draft]').forEach((input) => input.addEventListener('input', () => { const i=Number(input.dataset.writingDraft); session.writingDrafts[i]=input.value; session.writingChecked[i]=false; saveState(); }));
    content.querySelectorAll('[data-writing-check]').forEach((button) => button.onclick = () => {
      const i=Number(button.dataset.writingCheck), task=tasks[i], value=session.writingDrafts[i] || '';
      if (session.writingChecked[i]) return;
      const accepted=(task.accepted || [task.model]).some((a)=>normalizedAnswer(a)===normalizedAnswer(value));
      const casing=capitalizationIssues(value,task.model); const ok=accepted && !casing.length; session.writingChecked[i]=true;
      const box=$(`writing-feedback-${i}`);
      box.innerHTML=ok?'<div class="feedback good">✓ Câu khớp đáp án tham khảo và viết hoa đúng.</div>':casing.length?`<div class="feedback bad">Cần viết hoa danh từ: <b>${esc(casing.join(', '))}</b>.</div>`:`<div class="feedback bad">Chưa khớp đáp án tham khảo. Kiểm tra chia động từ, mạo từ và trật tự từ.</div>`;
      const skillTag = window.DeutschCoachEngine.normalizeSkillTag(task.focus || '', task.prompt || 'writing');
      if (!ok) addMistake(`write-${session.lessonSession.lessonIndex}-${i}`,task.prompt,task.model,casing.length?`Cần viết hoa danh từ: ${casing.join(', ')}`:`Đáp án tham khảo: ${task.model}`,'writing',skillTag);
      else recordSkillResult(skillTag, true);
      saveState();
    });
    content.querySelectorAll('[data-writing-model]').forEach((button) => button.onclick = () => {
      const i=Number(button.dataset.writingModel), task=tasks[i]; $(`writing-feedback-${i}`).innerHTML=`<div class="feedback unknown">Đáp án tham khảo: <b>${esc(task.model)}</b></div>`;
    });
    content.querySelectorAll('[data-char]').forEach((button) => button.onclick = () => {
      const input = content.querySelector('[data-writing-draft]:focus') || content.querySelector('[data-writing-draft]');
      if (!input) return; const i=Number(input.dataset.writingDraft); input.value += button.dataset.char; session.writingDrafts[i]=input.value; saveState(); input.focus();
    });
  }

  function speak(text) {
    if (!('speechSynthesis' in window)) {
      const status = document.createElement('p');
      status.className = 'small muted';
      status.textContent = 'Trình duyệt này chưa hỗ trợ đọc văn bản.';
      $('lessonContent').append(status);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    utterance.rate = 0.86;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase() === 'de-de');
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function addLessonVocabularyReviews(lessonIndex) {
    const lesson = lessons[lessonIndex];
    (lesson.words || []).forEach((word, wordIndex) => {
      const isNoun = ['der', 'die', 'das'].includes(word[0]);
      const german = isNoun ? `${word[0]} ${word[1]}` : (word[1] || word[0]);
      if (!german || !word[3]) return;
      addReview({
        id: `vocab-${lessonIndex}-${wordIndex}`,
        type: 'vocabulary',
        topicTag: 'Wortschatz',
        prompt: `Dịch sang tiếng Đức: ${word[3]}`,
        answer: german,
        plural: isNoun && word[2] ? `Số nhiều: ${word[2]}` : '',
        explanation: isNoun ? `Hãy ghi nhớ cả mạo từ và số nhiều của ${german}.` : `Đọc và phát âm từ ${german}.`,
        step: 0,
        due: Date.now() + DAY
      });
    });
  }

  function completeLesson() {
    const lessonIndex = state.lessonSession.lessonIndex;
    const firstCompletion = !state.completed.includes(lessonIndex);
    if (firstCompletion) state.completed.push(lessonIndex);
    state.lessonProgress[lessonIndex] = true;
    state.completedLessonIds = [...new Set([...(state.completedLessonIds || []), lessons[lessonIndex]?.id].filter(Boolean))];
    if (firstCompletion) addLessonVocabularyReviews(lessonIndex);
    markStudyDay();
    state.activeLesson = null;
    state.activeStep = 0;
    state.lessonSession = null;
    saveState();
    setPage('home');
    $('progressText').textContent = `Đã hoàn thành “${lessons[lessonIndex].title}”. Từ vựng và lỗi sai đã được đưa vào lịch ôn.`;
  }

  function renderReviews() {
    const engine = window.DeutschCoachEngine;
    const allDueCount = state.reviews.filter((item) => Number(item.due) <= Date.now() && (!reviewTopicFilter || String(item.skillTag || item.topicTag || item.type || 'allgemein').toLowerCase() === reviewTopicFilter.toLowerCase())).length;
    const due = engine.selectDueReviews(state.reviews, Date.now(), 20, reviewTopicFilter);
    const tags = [...new Set(state.reviews.map((item) => String(item.skillTag || item.topicTag || item.type || 'allgemein')))].sort();
    const labelFor = (tag) => engine.SKILLS[tag]?.label || tag;
    $('reviewSummary').textContent = due.length + ' mục trong phiên này / ' + allDueCount + ' mục đến hạn' + (reviewTopicFilter ? ' · đang lọc: ' + labelFor(reviewTopicFilter) : '') + ' · ' + state.reviews.filter((item) => item.type === 'vocabulary').length + ' thẻ từ vựng đang theo dõi. Hàng đợi phân bổ xen kẽ theo kỹ năng.';
    $('reviewItems').innerHTML = (tags.length ? '<div class="actions">' + tags.map((tag) => '<button class="btn small" data-review-filter="' + esc(tag) + '">' + esc(labelFor(tag)) + '</button>').join('') + '</div>' : '') +
      (reviewTopicFilter ? '<button class="btn" id="reviewClearFilter">Bỏ lọc</button>' : '') +
      (!due.length ? '<div class="notice">' + (reviewTopicFilter ? 'Nhóm này hiện không có mục ôn đến hạn. Hãy bỏ lọc để xem toàn bộ hàng đợi.' : 'Hiện không có mục ôn đến hạn.') + '</div>' :
      due.map((item) => {
        const skill = String(item.skillTag || item.topicTag || item.type || 'allgemein');
        const pool = [...new Set(state.reviews.filter((r) => r.id !== item.id && r.answer && String(r.skillTag || r.topicTag || r.type || 'allgemein') === skill).map((r) => r.answer))].slice(0, 3);
        const choices = [item.answer || item.detail || 'Xem lại ghi chú lỗi cũ.', ...pool];
        let order = reviewAnswerOrders.get(item.id);
        if (!order || order.length !== choices.length) { order = shuffleIndices(choices.length); reviewAnswerOrders.set(item.id, order); }
        return '<div class="wordcard review-card" data-review-card="' + esc(item.id) + '"><div class="pill">' + esc(labelFor(skill)) + '</div><h3>' + esc(item.prompt || item.title) + '</h3>' +
          (choices.length > 1 ? '<div class="review-options">' + order.map((n, i) => '<button class="option" data-review-choice="' + n + '" data-review-id="' + esc(item.id) + '">' + (i + 1) + '. ' + esc(choices[n]) + '</button>').join('') + '</div>' : '') +
          '<button class="btn" data-reveal-review="' + esc(item.id) + '">Hiện đáp án</button><div class="answer-block" hidden><p><b>' + esc(choices[0]) + '</b></p><p class="small">' + esc(item.explanation || '') + '</p><div class="review-actions"><button class="btn primary" data-review-result="remember" data-review-id="' + esc(item.id) + '">Tôi nhớ</button><button class="btn" data-review-result="forgot" data-review-id="' + esc(item.id) + '">Chưa nhớ</button></div></div></div>';
      }).join(''));
    $('reviewItems').querySelectorAll('[data-review-filter]').forEach((button) => button.onclick = () => { reviewTopicFilter = button.dataset.reviewFilter; revealedReviews.clear(); renderReviews(); });
    if ($('reviewClearFilter')) $('reviewClearFilter').onclick = () => { reviewTopicFilter = null; renderReviews(); };
    $('reviewItems').querySelectorAll('[data-copy-review]').forEach((button) => button.onclick = async () => { const item = state.reviews.find((r) => r.id === button.dataset.copyReview); if (!item) return; const text = 'Giải thích câu hỏi tiếng Đức bằng tiếng Việt, nêu quy tắc và ví dụ.\nCâu hỏi: ' + item.prompt + '\nĐáp án tham khảo: ' + item.answer + '\nGiải thích: ' + item.explanation; try { await navigator.clipboard.writeText(text); button.textContent = 'Đã sao chép'; } catch { button.textContent = 'Không thể sao chép'; } });
    $('reviewItems').querySelectorAll('[data-review-choice]').forEach((button) => button.onclick = () => {
      const item = state.reviews.find((r) => r.id === button.dataset.reviewId), card = button.closest('.review-card');
      if (!item || !card || card.dataset.choiceLocked === 'true') return;
      const correct = Number(button.dataset.reviewChoice) === 0;
      card.dataset.choiceLocked = 'true';
      card.querySelectorAll('[data-review-choice]').forEach((option) => { option.disabled = true; if (Number(option.dataset.reviewChoice) === 0) option.classList.add('correct'); });
      button.classList.add(correct ? 'correct' : 'wrong');
      const note = document.createElement('p'); note.className = 'notice small'; note.textContent = correct ? 'Chính xác. Hãy tự đánh giá mức độ ghi nhớ bên dưới.' : 'Chưa đúng. Hãy chọn “Chưa nhớ” để lịch ôn quay về 1 ngày.'; card.append(note);
    });
    $('reviewItems').querySelectorAll('[data-reveal-review]').forEach((button) => button.onclick = () => { const box = button.nextElementSibling; box.hidden = false; button.disabled = true; button.textContent = 'Đã mở đáp án'; });
    $('reviewItems').querySelectorAll('[data-review-result]').forEach((button) => button.onclick = () => {
      const item = state.reviews.find((r) => r.id === button.dataset.reviewId); if (!item) return;
      const updated = engine.advanceReview(item, button.dataset.reviewResult === 'remember', Date.now());
      Object.assign(item, updated);
      revealedReviews.delete(item.id); reviewAnswerOrders.delete(item.id); saveState(); renderReviews(); renderHome();
    });
  }
  window.setReviewTopicFilter = (tag) => { reviewTopicFilter = tag || null; setPage('review'); };

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'deutsch-coach-progress.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    function closeProfileMenu() { const menu = $('profileMenu'); if (menu) menu.classList.add('hide'); }
    function showProfileMenu() {
      let menu = $('profileMenu');
      if (!menu) { menu = document.createElement('div'); menu.id = 'profileMenu'; menu.className = 'profile-menu'; $('profileBar').appendChild(menu); }
      menu.innerHTML = '';
      const change = document.createElement('button'); change.type = 'button'; change.className = 'profile-menu-item'; change.textContent = 'Đổi hồ sơ';
      change.onclick = () => { menu.innerHTML = ''; profiles.filter((p) => p.id !== learnerProfile.id).forEach((profile) => { const item = document.createElement('button'); item.type = 'button'; item.className = 'profile-menu-item'; item.textContent = profile.name || 'Hồ sơ chưa đặt tên'; item.onclick = () => { learnerProfile = profile; persistProfiles(); state = loadState(); closeProfileMenu(); setPage('home'); }; menu.appendChild(item); }); if (!menu.children.length) { const empty = document.createElement('span'); empty.className = 'profile-menu-empty'; empty.textContent = 'Chưa có hồ sơ khác'; menu.appendChild(empty); } };
      const create = document.createElement('button'); create.type = 'button'; create.className = 'profile-menu-item'; create.textContent = '＋ Hồ sơ mới';
      create.onclick = () => { learnerProfile = { id: (crypto.randomUUID ? crypto.randomUUID() : 'local-' + Date.now()), name: '' }; state = loadState(); closeProfileMenu(); $('profileName').value = ''; $('profileName').classList.remove('hide'); $('saveProfile').classList.remove('hide'); $('profileIdentity').textContent = 'Nhập tên để tạo hồ sơ mới trên thiết bị này.'; $('profileName').focus(); };
      menu.append(change, create); menu.classList.remove('hide');
    }
    $('saveProfile').onclick = () => { const name = $('profileName').value.trim(); if (!name) { $('profileName').focus(); $('profileIdentity').textContent = 'Vui lòng nhập tên muốn sử dụng.'; return; } learnerProfile.name = name.slice(0, 60); const existing = profiles.find((p) => p.id === learnerProfile.id); if (existing) existing.name = learnerProfile.name; else profiles.push(learnerProfile); persistProfiles(); closeProfileMenu(); renderHome(); };
    document.querySelectorAll('[data-page]').forEach((button) => button.onclick = () => setPage(button.dataset.page));
    $('startDiag').onclick = () => startDiagnostic(false);
    $('startA0').onclick = () => { state.placement = { score: 0, level: 'Nền tảng A0', recommendedLevel: 'A1', track: 'A0 → A1', weakest: 'vocab', weakestRate: 0, domains: {}, advice: 'Bắt đầu từ nền tảng A1. Bạn có thể học tuần tự và bỏ qua phần đã biết.', known: 0, unknown: diagnostic.length, confidence: 0, at: Date.now() }; state.diagnosticSession = null; saveState(); startLesson(0); };
    $('switchProfile').onclick = () => { const menu = $('profileMenu'); if (menu && !menu.classList.contains('hide')) closeProfileMenu(); else showProfileMenu(); };
    $('reviewDiagnostic').onclick = () => startDiagnostic(false);
    $('startNext').onclick = () => {
      if (state.lessonSession) startLesson(state.lessonSession.lessonIndex);
      else {
        const next = nextLesson();
        if (next) startLesson(lessons.indexOf(next));
      }
    };
    $('diagBack').onclick = () => {
      if (!state.diagnosticSession?.active || state.diagnosticSession.index <= 0) return;
      state.diagnosticSession.index -= 1;
      saveState();
      renderDiagnostic();
    };
    $('diagNext').onclick = () => {
      const session = state.diagnosticSession;
      if (!session || session.answers[session.index] === undefined) return;
      if (session.index < diagnostic.length - 1) {
        session.index += 1;
        saveState();
        renderDiagnostic();
      } else {
        finishDiagnostic();
      }
    };
    $('lessonPrev').onclick = () => {
      if (!state.lessonSession || state.lessonSession.step <= 0) return;
      state.lessonSession.step -= 1;
      state.activeStep = state.lessonSession.step;
      saveState();
      renderLesson();
    };
    $('lessonNext').onclick = () => {
      if (!state.lessonSession) return;
      if (state.lessonSession.step < 5) {
        state.lessonSession.step += 1;
        state.activeStep = state.lessonSession.step;
        saveState();
        renderLesson();
      } else {
        completeLesson();
      }
    };
    $('backHome').onclick = () => setPage('home');
    $('themeBtn').onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : '';
      $('themeBtn').textContent = state.theme === 'dark' ? '☀' : '☾';
      saveState();
    };
    $('exportBtn').onclick = exportData;
    $('exportBtn2').onclick = exportData;
    $('importBtn').onclick = () => $('importFile').click();
    $('importFile').onchange = async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const imported = JSON.parse(await file.text());
        const validation = dataSafety.validateBackup(imported);
        if (!validation.ok) throw new Error(validation.reason);
        const candidate = { ...structuredClone(defaultState), ...imported };
        candidate.version = 8;
        candidate.schemaVersion = 8;
        candidate.phase2 = imported.phase2 && typeof imported.phase2 === 'object' ? imported.phase2 : { reading: null, writing: [] };
        candidate.stats = imported.stats && typeof imported.stats === 'object' ? { ...defaultState.stats, ...imported.stats } : { ...defaultState.stats };
        candidate.skillStats = imported.skillStats && typeof imported.skillStats === 'object' ? imported.skillStats : {};
        candidate.completed = imported.completed;
        candidate.mistakes = Array.isArray(imported.mistakes) ? imported.mistakes : [];
        candidate.reviews = imported.reviews.map((item) => ({
          ...item, topicTag: item.topicTag || item.skillTag || item.type || 'legacy',
          skillTag: item.skillTag || window.DeutschCoachEngine.normalizeSkillTag(item.topicTag || item.type || 'allgemein'),
          prompt: item.prompt || item.title || 'Ôn tập', answer: item.answer || item.detail || '',
          explanation: item.explanation || item.detail || '', type: item.type || 'legacy',
          step: Number.isFinite(item.step) ? Math.max(0, Math.min(3, item.step)) : 0,
          due: Number.isFinite(item.due) ? item.due : Date.now()
        }));
        candidate.lessonSession = imported.lessonSession ? { ...imported.lessonSession, step: migrateLessonStep(imported.lessonSession.step || 0, Number(imported.version || imported.schemaVersion || 4)), readingAnswers: imported.lessonSession.readingAnswers || {}, buildDrafts: imported.lessonSession.buildDrafts || {}, writingDrafts: imported.lessonSession.writingDrafts || (imported.lessonSession.writeDraft ? [imported.lessonSession.writeDraft] : []), writingChecked: imported.lessonSession.writingChecked || [] } : (Number.isInteger(imported.activeLesson) ? { lessonIndex: imported.activeLesson, step: migrateLessonStep(imported.activeStep || 0, Number(imported.version || imported.schemaVersion || 4)), answers: {}, order: {}, readingAnswers: {}, buildDrafts: {}, writingDrafts: [], writingChecked: [] } : null);
        candidate.diagnosticSession = imported.diagnosticSession && typeof imported.diagnosticSession === 'object' ? imported.diagnosticSession : null;
        candidate.studyDays = Array.isArray(imported.studyDays) ? imported.studyDays : [];
        const writeResult = dataSafety.writeJSON(localStorage, storageKey(), candidate);
        if (!writeResult.ok) throw new Error('Trình duyệt không thể ghi bản sao lưu (có thể hết dung lượng).');
        state = candidate;
        statePersistenceBlocked = false;
        stateStorageIssue = '';
        renderHome();
        setPage('home');
        $('progressText').textContent = 'Đã nhập bản sao lưu hợp lệ. Dữ liệu tiến độ đã được ghi thành công.';
        event.target.value = '';
      } catch (error) {
        $('progressText').textContent = 'Không nhập được: ' + (error?.message || 'JSON không hợp lệ') + '. Dữ liệu hiện tại được giữ nguyên.';
        event.target.value = '';
      }
    };

    $('resetBtn').onclick = () => {
      if (confirm('Bước 1/2: Bạn đã xuất JSON sao lưu chưa? Nếu chưa, hãy hủy và xuất dữ liệu trước.')) {
        if (!confirm('Bước 2/2: Xác nhận xóa toàn bộ tiến độ của hồ sơ hiện tại? Thao tác này không thể hoàn tác.')) return;
        state = structuredClone(defaultState);
        state.phase2 = { reading: null, writing: [] };
        saveState();
        renderHome();
        setPage('home');
      }
    };
    $('reviewStart').onclick = renderReviews;
    $('askExplain').onclick = () => {
      const question = $('askInput').value.trim().toLowerCase();
      const rules = [
        ['ich bin', 'Ich bin là dạng chia của sein với ich. bin dùng cho ich; bist dùng cho du; ist dùng cho er/sie/es.'],
        ['der die das', 'Der là giống đực, die giống cái, das giống trung. Giống ngữ pháp cần học cùng danh từ; không luôn trùng giới tính tự nhiên.'],
        ['akkusativ', 'Akkusativ thường đánh dấu tân ngữ trực tiếp. Với giống đực: der → den, ein → einen; giống cái và trung tính không đổi ở mạo từ xác định.'],
        ['aus', 'aus chỉ nguồn gốc và đi với Dativ: Ich komme aus Vietnam.'],
        ['möchte', 'möchte là cách lịch sự để diễn đạt mong muốn: Ich möchte einen Kaffee, bitte.'],
        ['trật tự', 'Trong câu trần thuật chính, động từ đã chia thường ở vị trí thứ hai. Nếu trạng ngữ đứng đầu: Heute lerne ich Deutsch.'],
        ['perfekt', 'Perfekt dùng trợ động từ haben/sein ở vị trí 2 và Partizip II thường ở cuối: Ich habe gelernt; Ich bin gegangen.']
      ];
      const found = rules.find(([term]) => question.includes(term));
      $('askOutput').textContent = found ? found[1] : 'Chưa có lời giải thích chuyên biệt trong thư viện ngoại tuyến. Hãy sao chép câu hỏi và gửi chatbot để được phân tích theo ngữ cảnh.';
    };
    $('copyQuestion').onclick = async () => {
      const text = `Tôi học tiếng Đức A0–A1. Hãy giải thích bằng tiếng Việt, chỉ rõ trật tự từ, cách chia và ví dụ: ${$('askInput').value}`;
      try {
        await navigator.clipboard.writeText(text);
        $('copyQuestion').textContent = 'Đã sao chép ✓';
      } catch (error) {
        $('askOutput').textContent = text;
      }
    };
    document.addEventListener('keydown', (event) => {
      if (!['1', '2', '3', '4'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (page === 'diagnostic' && state.diagnosticSession?.active) {
        const buttons = [...$('diagArea').querySelectorAll('[data-i]:not(:disabled)')].filter((button) => button.dataset.i !== '-1');
        buttons[Number(event.key) - 1]?.click();
      } else if (page === 'lesson' && state.lessonSession?.step === 3) {
        const qButtons = [...$('lessonContent').querySelectorAll('[data-q][data-a]:not(:disabled)')];
        const questionGroups = [...new Set(qButtons.map((button) => button.dataset.q))];
        const firstUnanswered = questionGroups.find((index) => state.lessonSession.answers[index] === undefined);
        if (firstUnanswered !== undefined) {
          qButtons.filter((button) => button.dataset.q === firstUnanswered && button.dataset.a !== '-1')[Number(event.key) - 1]?.click();
        }
      }
    });
  }

  function normalizeLesson(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') throw new Error('Lesson thiếu id hợp lệ.');
    if (raw.schemaVersion !== 2) return raw; // Legacy v1 lesson adapter: existing tuples remain unchanged.
    const tr = raw.translation || {};
    return {
      ...raw,
      goal: raw.goal || tr.vi || '',
      patterns: (raw.patterns || []).map((p) => [p.de, p.vi, p.explanation?.vi || '', p.explanation?.en || '']),
      words: (raw.vocabulary || []).map((v) => [v.article || v.pos || '', v.word || '', v.plural || '', v.translation?.vi || '', v.translation?.en || '', v.emoji || '']),
      dialogue: (raw.dialogue || []).map((d) => ({speaker:d.speaker || '', de:d.de || '', vi:d.vi || '', en:d.en || ''})),
      reading: raw.reading ? {...raw.reading, translation: typeof raw.reading.translation === 'string' ? raw.reading.translation : (raw.reading.translation?.vi || ''), questions: (raw.reading.questions || []).map((q) => Array.isArray(q) ? q : [q.prompt, q.options, q.answerIndex, q.explanation?.vi || ''])} : null,
      quiz: (raw.quiz || []).map((q) => Array.isArray(q) ? q : [q.prompt, q.options, q.answerIndex, q.explanation?.vi || '', q.category || 'grammar']),
      build: (raw.build || []).map((b) => Array.isArray(b) ? b : b),
      writing: (raw.writing || []).map((w) => ({...w, prompt:w.prompt, model:w.model, accepted:w.accepted || [w.model], focus:w.focus || w.explanation?.vi || ''}))
    };
  }

  function reconcileStableLessonIds() {
    const byId = new Map(lessons.map((lesson, index) => [lesson.id, index]));
    if (!Array.isArray(state.completedLessonIds) || !state.completedLessonIds.length) {
      state.completedLessonIds = [...new Set((state.completed || []).map((index) => lessons[index]?.id).filter(Boolean))];
    }
    state.completed = [...new Set([...(state.completed || []), ...state.completedLessonIds.map((id) => byId.get(id)).filter(Number.isInteger)])];
    if (state.lessonSession) {
      const savedId = state.lessonSession.lessonId || state.activeLessonId;
      const resolved = savedId ? byId.get(savedId) : state.lessonSession.lessonIndex;
      if (Number.isInteger(resolved) && resolved >= 0 && resolved < lessons.length) {
        state.lessonSession.lessonIndex = resolved;
        state.lessonSession.lessonId = lessons[resolved].id;
        state.activeLesson = resolved;
        state.activeLessonId = lessons[resolved].id;
      }
    }
    saveState();
  }

  window.DeutschCoach = {
    getState: () => state,
    saveState: () => saveState(),
    addReview: (item) => { const record = addReview(item); saveState(); return record; },
    addMistake,
    recordSkillResult: (tag, correct) => { recordSkillResult(tag, correct); saveState(); },
    getWeaknesses: () => window.DeutschCoachEngine.diagnoseWeaknesses(state.skillStats || {}, 5, 2)
  };

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});

  async function init() {
    const load = (file) => fetch(file).then((response) => { if (!response.ok) throw new Error(file); return response.json(); });
    const [diag, legacy, plan, explanationData, course, manifest] = await Promise.all([
      load('data/diagnostic.json'), load('data/lessons-a1.json'), load('data/roadmap.json'),
      load('data/explanations.json'), load('data/curriculum-a1-c1.json'), load('data/content-manifest.json')
    ]);
    diagnostic = diag; roadmap = plan; explanations = explanationData; curriculum = course; contentManifest = manifest;
    const batches = Array.isArray(manifest.lessonBatches) && manifest.lessonBatches.length
      ? manifest.lessonBatches : ['data/lessons-expanded-batch1.json'];
    const batchData = await Promise.all(batches.map(load));
    lessons = [...legacy, ...batchData.flat()].map(normalizeLesson);
    const ids = lessons.map((lesson) => lesson.id);
    if (new Set(ids).size !== ids.length) throw new Error('Trùng lesson id giữa các batch dữ liệu.');
    const totalQuiz = lessons.reduce((sum, lesson) => sum + (lesson.quiz || []).length, 0);
    const availableExplanations = Object.keys(explanations).length;
    if (!diagnostic.length || !lessons.length || availableExplanations < totalQuiz) {
      throw new Error(`Thiếu dữ liệu: ${diagnostic.length} câu đầu vào, ${lessons.length} bài, ${availableExplanations}/${totalQuiz} lời giải thích.`);
    }
    reconcileStableLessonIds();
    bindEvents();
    saveState();
    document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : '';
    $('themeBtn').textContent = state.theme === 'dark' ? '☀' : '☾';
    if (statePersistenceBlocked) {
      const warning = document.createElement('div'); warning.className = 'notice danger';
      warning.textContent = 'BẢO VỆ DỮ LIỆU: ' + stateStorageIssue + ' Ứng dụng không tự tạo hoặc ghi đè tiến độ rỗng. Hãy sao lưu/kiểm tra dữ liệu trước khi tiếp tục.';
      $('app').prepend(warning);
    }
    if (profileRegistryIssue) {
      const warning = document.createElement('div'); warning.className = 'notice'; warning.textContent = profileRegistryIssue;
      $('app').prepend(warning);
    }
    if (state.diagnosticSession?.active) { page = 'diagnostic'; setPage('diagnostic'); }
    else if (state.lessonSession && !state.completed.includes(state.lessonSession.lessonIndex)) { page = 'home'; renderHome(); }
    else renderHome();
  }

  init().catch((error) => {
    console.error(error);
    const root = $('app');
    if (root) {
      const notice = document.createElement('div');
      notice.className = 'notice';
      notice.textContent = `Không tải được dữ liệu học: ${error.message}. Hãy kiểm tra các tệp trong thư mục data/.`;
      root.prepend(notice);
    }
  });
})();