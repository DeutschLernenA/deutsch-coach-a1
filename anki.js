(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const engine = () => window.DeutschCoachVocabEngine;
  const api = () => window.DeutschCoach || null;
  const learnerState = () => api()?.getState?.() || null;
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  let dataset = null;
  let loading = null;
  let mode = 'flashcards';
  let searchText = '';
  let levelFilter = 'all';
  let posFilter = 'all';
  let visibleLimit = 50;
  let flashSession = null;
  let quizSession = null;
  let activeEntryId = null;

  const hasGermanWord = (entry) => Boolean(engine()?.wordOf(entry));
  const hasEnglishMeaning = (entry) => engine()?.meaningsOf(entry).length > 0;
  const entryId = (entry) => String(entry?.ankiNoteId ?? '');
  const VI_GLOSS = Object.freeze({
    'to be':'là, ở, thì','to have':'có','to come':'đến, tới','to go':'đi','to do':'làm','to make':'làm, tạo ra',
    'to say':'nói','to speak':'nói','to talk':'trò chuyện','to see':'nhìn thấy','to look':'nhìn','to watch':'xem',
    'to hear':'nghe thấy','to listen':'lắng nghe','to know':'biết','to think':'nghĩ','to want':'muốn','to need':'cần',
    'to like':'thích','to love':'yêu, yêu thích','to work':'làm việc','to live':'sống','to eat':'ăn','to drink':'uống',
    'to read':'đọc','to write':'viết','to learn':'học','to study':'học, nghiên cứu','to ask':'hỏi','to answer':'trả lời',
    'to take':'lấy, mang','to give':'đưa, cho','to get':'nhận, lấy, trở nên','to find':'tìm thấy','to put':'đặt, để',
    'to bring':'mang, đem','to buy':'mua','to sell':'bán','to pay':'trả tiền','to wait':'chờ, đợi','to stay':'ở lại',
    'to leave':'rời đi','to start':'bắt đầu','to begin':'bắt đầu','to finish':'hoàn thành, kết thúc','to open':'mở',
    'to close':'đóng','to help':'giúp đỡ','to play':'chơi','to drive':'lái xe','to travel':'du lịch, đi lại',
    'to call':'gọi','to meet':'gặp','to remember':'nhớ','to forget':'quên','to understand':'hiểu','to use':'sử dụng',
    'to show':'cho thấy','to try':'thử, cố gắng','to become':'trở thành, trở nên','to feel':'cảm thấy','to sleep':'ngủ',
    'to wake up':'thức dậy','to sit':'ngồi','to stand':'đứng','to walk':'đi bộ','to run':'chạy','to arrive':'đến nơi',
    'to return':'quay lại, trở về','to happen':'xảy ra','to mean':'có nghĩa là','to believe':'tin, tin tưởng'
  });

  async function loadDataset() {
    if (dataset) return dataset;
    if (loading) return loading;
    loading = Promise.all(Array.from({ length: 6 }, (_, index) => {
      const name = 'data/anki-full-' + String(index).padStart(2, '0') + '.txt';
      return fetch(name).then((response) => {
        if (!response.ok) throw new Error('Không tải được phần dữ liệu Anki ' + (index + 1) + '/6 (' + response.status + ').');
        return response.text();
      });
    })).then(async (chunks) => {
      const encoded = chunks.join('').replace(/\s+/g, '');
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Trình duyệt chưa hỗ trợ giải nén bộ từ vựng. Hãy cập nhật Chrome, Edge, Firefox hoặc Safari.');
      }
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const data = await new Response(stream).json();
      if (data.schemaVersion !== 2 || !Array.isArray(data.entries) || data.entries.length !== 5009) {
        throw new Error('Kho từ vựng không đúng phiên bản hoặc thiếu bản ghi; cần đủ 5.009 mục.');
      }
      if (new Set(data.entries.map(entryId)).size !== data.entries.length) {
        throw new Error('Kho từ vựng có ID Anki trùng nhau; đã dừng để tránh ghi đè tiến độ.');
      }
      dataset = data;
      return data;
    }).finally(() => { loading = null; });
    return loading;
  }

  function allEntries() {
    return dataset?.entries || [];
  }

  function filteredEntries() {
    return allEntries().filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (posFilter !== 'all' && !(entry.partOfSpeech || []).includes(posFilter)) return false;
      if (!searchText) return true;
      const details = engine().explanationOf(entry);
      const haystack = [
        details.word, entry.german?.display, entry.german?.lemma, details.primaryMeaning,
        ...details.meanings.map((meaning) => meaning.text),
        ...details.examples.flatMap((example) => [example.de, example.en]),
        details.ipa, details.level
      ].join(' ').toLocaleLowerCase();
      return haystack.includes(searchText);
    });
  }

  function studyProgress() {
    const state = learnerState();
    if (!state) return { cards: {}, totalAnswers: 0, correctAnswers: 0 };
    if (!state.vocabularyStudy || typeof state.vocabularyStudy !== 'object') {
      state.vocabularyStudy = { cards: {}, totalAnswers: 0, correctAnswers: 0, lastStudyAt: 0 };
    }
    if (!state.vocabularyStudy.cards || typeof state.vocabularyStudy.cards !== 'object') state.vocabularyStudy.cards = {};
    if (!Number.isFinite(state.vocabularyStudy.totalAnswers)) state.vocabularyStudy.totalAnswers = 0;
    if (!Number.isFinite(state.vocabularyStudy.correctAnswers)) state.vocabularyStudy.correctAnswers = 0;
    return state.vocabularyStudy;
  }

  function cardProgress(entry) {
    const progress = studyProgress();
    return engine().progressOf(progress, entryId(entry));
  }

  function saveProgress(entry, rating) {
    const progress = studyProgress();
    const previous = engine().progressOf(progress, entryId(entry));
    progress.cards[entryId(entry)] = engine().applyRating(previous, rating);
    progress.totalAnswers += 1;
    if (rating !== 'again') progress.correctAnswers += 1;
    progress.lastStudyAt = Date.now();
    api()?.saveState?.();
    return progress.cards[entryId(entry)];
  }

  function shuffle(values) {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  function pickStudyEntries(limit = 10, preferredId = null) {
    const candidates = filteredEntries().filter((entry) => hasGermanWord(entry) && hasEnglishMeaning(entry));
    if (preferredId) {
      const preferred = candidates.find((entry) => entryId(entry) === String(preferredId));
      if (preferred) return [preferred];
    }
    const now = Date.now();
    const due = [];
    const fresh = [];
    const known = [];
    candidates.forEach((entry) => {
      const progress = cardProgress(entry);
      if (!progress.seen) fresh.push(entry);
      else if (Number(progress.dueAt) <= now) due.push(entry);
      else known.push(entry);
    });
    due.sort((a, b) => {
      const pa = cardProgress(a), pb = cardProgress(b);
      const overdueA = now - (Number(pa.dueAt) || 0);
      const overdueB = now - (Number(pb.dueAt) || 0);
      return overdueB - overdueA || (Number(pb.incorrect) || 0) - (Number(pa.incorrect) || 0);
    });
    const picked = due.slice(0, limit);
    const remaining = Math.max(0, limit - picked.length);
    picked.push(...shuffle(fresh).slice(0, remaining));
    if (picked.length < limit) picked.push(...shuffle(known).slice(0, limit - picked.length));
    return picked;
  }

  function renderSummary() {
    const entries = allEntries();
    const counts = dataset?.auditSummary?.levels || {};
    const progress = studyProgress();
    const records = Object.values(progress.cards || {});
    const known = records.filter((item) => item.status === 'known').length;
    const learning = records.filter((item) => item.seen && item.status !== 'known').length;
    const due = records.filter((item) => item.seen && Number(item.dueAt) <= Date.now()).length;
    const host = $('ankiSummary');
    if (!host) return;
    host.innerHTML =
      '<div class="vocab-stats">' +
        '<div class="vocab-stat"><b>' + entries.length.toLocaleString('vi-VN') + '</b><span>Thẻ trong thư viện</span></div>' +
        '<div class="vocab-stat"><b>' + known.toLocaleString('vi-VN') + '</b><span>Đã nhớ vững</span></div>' +
        '<div class="vocab-stat"><b>' + learning.toLocaleString('vi-VN') + '</b><span>Đang học</span></div>' +
        '<div class="vocab-stat"><b>' + due.toLocaleString('vi-VN') + '</b><span>Đến hạn ôn</span></div>' +
      '</div>' +
      '<div class="vocab-level-summary">A1 ' + (counts.A1 || 0) + ' · A2 ' + (counts.A2 || 0) +
      ' · B1 ' + (counts.B1 || 0).toLocaleString('vi-VN') + ' · B2+ ' + (counts['B2+'] || 0).toLocaleString('vi-VN') +
      ' <span> · nguồn Anki 5.009 mục</span></div>';
    const pos = $('ankiPosFilter');
    if (pos && pos.options.length <= 1) {
      const totals = new Map();
      entries.forEach((entry) => (entry.partOfSpeech || []).forEach((tag) => totals.set(tag, (totals.get(tag) || 0) + 1)));
      [...totals.entries()].sort((a, b) => b[1] - a[1]).forEach(([tag, count]) => {
        const option = document.createElement('option');
        option.value = tag;
        option.textContent = (engine().POS_LABELS[tag] || tag) + ' (' + count + ')';
        pos.append(option);
      });
    }
  }

  function renderExamples(details) {
    if (!details.examples.length) return '<p class="small muted">Nguồn không có câu ví dụ cho mục này.</p>';
    return '<div class="vocab-examples"><h4>Ví dụ trong ngữ cảnh</h4>' + details.examples.map((example, index) =>
      '<div class="vocab-example"><div class="vocab-example-number">Ví dụ ' + (index + 1) + '</div>' +
      '<div class="vocab-example-de">' + esc(example.de) + '</div>' +
      (example.en ? '<div class="vocab-example-en">' + esc(example.en) + '</div>' : '') +
      '</div>'
    ).join('') + '</div>';
  }

  function renderGrammar(details, entry) {
    const parts = [];
    const pos = details.pos.join(' · ') || 'Chưa phân loại';
    parts.push('<div class="vocab-fact"><span>Từ loại</span><b>' + esc(pos) + '</b></div>');
    if (details.article) parts.push('<div class="vocab-fact"><span>Mạo từ / giống</span><b>' + esc(details.article) + ' · ' + (details.article === 'der' ? 'giống đực' : (details.article === 'die' ? 'giống cái' : 'giống trung')) + '</b></div>');
    else if ((entry.partOfSpeech || []).includes('noun')) parts.push('<div class="vocab-fact"><span>Mạo từ / giống</span><b>Chưa đủ căn cứ trong nguồn</b></div>');
    if (details.explicitPlural) parts.push('<div class="vocab-fact"><span>Số nhiều</span><b>' + esc(details.explicitPlural) + '</b></div>');
    else if (details.pluralNotation) parts.push('<div class="vocab-fact"><span>Ký hiệu số nhiều nguồn</span><b>' + esc(details.pluralNotation) + '</b></div>');
    if (details.ipa) parts.push('<div class="vocab-fact"><span>IPA</span><b>/' + esc(details.ipa) + '/</b></div>');
    if (details.level) parts.push('<div class="vocab-fact"><span>CEFR</span><b>' + esc(details.level) + '</b></div>');
    let html = '<div class="vocab-facts">' + parts.join('') + '</div>';
    if (details.conjugationForms.length) {
      const ich = details.conjugationForms.find((form) => form.person.toLowerCase() === 'ich');
      if (ich) html += '<div class="vocab-verb-note"><b>Ghi nhớ:</b> „' + esc(ich.form) + '“ là dạng Präsens dùng với chủ ngữ „ich“ của động từ „' + esc(details.word) + '“.</div>';
      html += '<div class="vocab-conjugation"><h4>Chia động từ · Präsens</h4><div class="vocab-forms">' +
        details.conjugationForms.map((form) =>
          '<div class="vocab-form"><span>' + esc(form.person) + '</span><b>' + esc(form.form) + '</b></div>'
        ).join('') + '</div></div>';
    }
    if (details.conjugationText) {
      html += '<details class="vocab-source-detail"><summary>Dạng quá khứ và ghi chú chia động từ</summary><p>' + esc(details.conjugationText) + '</p></details>';
    }
    if (details.wordFamily) {
      const family = Array.isArray(details.wordFamily) ? details.wordFamily.join(' · ') : String(details.wordFamily);
      html += '<div class="vocab-source-detail"><b>Word family:</b> ' + esc(family) + '</div>';
    }
    if (details.qualityFlags.length) {
      html += '<details class="vocab-source-detail"><summary>Lưu ý chất lượng nguồn (' + details.qualityFlags.length + ')</summary><ul>' +
        details.qualityFlags.map((flag) => '<li>' + esc(flag.replaceAll('_', ' ')) + '</li>').join('') + '</ul></details>';
    }
    return html;
  }

  function renderCardExplanation(entry, feedback = false) {
    const details = engine().explanationOf(entry);
    const vietnameseGloss = VI_GLOSS[details.primaryMeaning.toLocaleLowerCase()] || '';
    const vietnameseHtml = vietnameseGloss ? '<div class="vocab-meaning-vietnamese"><span>Gợi nghĩa tiếng Việt</span><b>' + esc(vietnameseGloss) + '</b></div>' : '';
    const meaningHtml = details.meanings.length
      ? '<div class="vocab-meaning-list">' + details.meanings.map((meaning, index) =>
          '<div class="vocab-meaning"><span class="vocab-meaning-index">' + (index + 1) + '</span><div><b>' + esc(meaning.text) + '</b>' +
          (meaning.partOfSpeech ? '<span class="small muted"> · ' + esc(meaning.partOfSpeech) + '</span>' : '') + '</div></div>'
        ).join('') + '</div>'
      : '<p class="small muted">Bản gốc không có nghĩa tiếng Anh cho mục này.</p>';
    return '<div class="vocab-answer-detail' + (feedback ? ' in-feedback' : '') + '">' +
      '<div class="vocab-answer-heading"><span>ĐÁP ÁN & GIẢI THÍCH</span><span class="pill">' + esc(details.level) + '</span></div>' +
      '<h3 class="vocab-answer-word">' + esc(details.word) + '</h3>' +
      (details.ipa ? '<div class="vocab-answer-ipa">/' + esc(details.ipa) + '/</div>' : '') +
      '<h4>Nghĩa của từ</h4>' + meaningHtml + vietnameseHtml +
      renderGrammar(details, entry) +
      renderExamples(details) +
      '<p class="vocab-source-note">Nghĩa và ví dụ tiếng Anh được giữ từ bộ Anki gốc. Phần nào nguồn không cung cấp sẽ không được tự suy đoán.</p>' +
      '</div>';
  }

  function speech(text) {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    utterance.rate = 0.88;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang?.toLowerCase() === 'de-de');
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function renderModeTabs() {
    document.querySelectorAll('[data-vocab-mode]').forEach((button) => {
      button.classList.toggle('active', button.dataset.vocabMode === mode);
      button.setAttribute('aria-pressed', button.dataset.vocabMode === mode ? 'true' : 'false');
    });
    const list = $('ankiList');
    const study = $('ankiStudyArea');
    if (list) list.classList.toggle('hide', mode !== 'library');
    if (study) study.classList.toggle('hide', mode === 'library');
  }

  function createFlashSession(preferredId = null) {
    const entries = pickStudyEntries(10, preferredId);
    flashSession = { queue: entries.map(entryId), index: 0, flipped: false, repeatCounts: {}, rated: 0, startedAt: Date.now() };
    activeEntryId = preferredId ? String(preferredId) : null;
  }

  function renderFlashcard() {
    const host = $('ankiStudyArea');
    if (!host) return;
    if (!flashSession || !flashSession.queue.length) createFlashSession();
    const entry = allEntries().find((item) => entryId(item) === flashSession.queue[flashSession.index]);
    if (!entry) {
      host.innerHTML = '<div class="vocab-empty">Không tìm thấy thẻ phù hợp với bộ lọc. Hãy đổi cấp độ hoặc từ loại.</div>';
      return;
    }
    const details = engine().explanationOf(entry);
    const flipped = flashSession.flipped;
    const progress = cardProgress(entry);
    const count = flashSession.index + 1;
    host.innerHTML =
      '<div class="vocab-study-top"><div><span class="vocab-mode-kicker">FLASHCARDS · THẺ GHI NHỚ</span><h3>Nhìn từ, tự nhớ nghĩa trước khi lật</h3></div>' +
      '<div class="vocab-counter">' + count + ' / ' + flashSession.queue.length + '</div></div>' +
      '<div class="progress vocab-progress"><i style="width:' + (count / flashSession.queue.length * 100) + '%"></i></div>' +
      '<div class="vocab-flashcard ' + (flipped ? 'is-flipped' : '') + '" id="vocabFlashcard">' +
        (flipped
          ? '<div class="vocab-card-back">' + renderCardExplanation(entry) + '</div>'
          : '<div class="vocab-card-front"><div class="vocab-card-meta"><span class="pill">' + esc(details.level) + '</span><span class="vocab-card-pos">' + esc(details.pos.join(' · ')) + '</span></div>' +
            '<div class="vocab-card-term">' + esc(details.word) + '</div>' +
            (details.ipa ? '<div class="vocab-card-ipa">/' + esc(details.ipa) + '/</div>' : '') +
            '<div class="vocab-card-front-actions"><button class="btn small" id="vocabSpeakFront" type="button">🔊 Nghe phát âm</button></div>' +
            '<div class="vocab-flip-hint">Nhớ nghĩa trong đầu rồi lật thẻ để kiểm tra</div></div>') +
      '</div>' +
      '<div class="vocab-card-actions">' +
        (!flipped ? '<button class="btn primary vocab-flip-button" id="vocabFlip" type="button">Lật thẻ <span>Space</span></button>' :
          '<div class="vocab-rating-title">Bạn nhớ từ này ở mức nào?</div>' +
          '<div class="vocab-ratings">' +
            '<button class="vocab-rate again" data-vocab-rating="again"><b>1 · Chưa nhớ</b><small>Lặp lại sau vài phút</small></button>' +
            '<button class="vocab-rate hard" data-vocab-rating="hard"><b>2 · Khó nhớ</b><small>Ôn lại ngày mai</small></button>' +
            '<button class="vocab-rate good" data-vocab-rating="good"><b>3 · Đã nhớ</b><small>Ôn theo lịch giãn cách</small></button>' +
            '<button class="vocab-rate easy" data-vocab-rating="easy"><b>4 · Rất dễ</b><small>Tăng khoảng cách ôn</small></button>' +
          '</div>') +
      '</div>' +
      '<div class="vocab-card-navigation"><button class="btn" id="vocabPrevious" ' + (flashSession.index === 0 ? 'disabled' : '') + '>← Trước</button>' +
        '<span class="small muted">' + (progress.seen ? ('Đã gặp ' + progress.seen + ' lần') : 'Thẻ mới') + '</span>' +
        '<button class="btn" id="vocabNext">Bỏ qua →</button></div>' +
      '<div class="vocab-session-footer"><button class="btn small" id="vocabRestart">Trộn và học 10 thẻ mới</button><button class="btn small" data-vocab-mode="learn">Chuyển sang luyện kiểm tra →</button></div>';

    const flip = () => { flashSession.flipped = !flashSession.flipped; renderFlashcard(); };
    $('vocabFlip')?.addEventListener('click', flip);
    $('vocabFlashcard')?.addEventListener('click', (event) => {
      if (event.target.closest('button, summary, a')) return;
      flip();
    });
    $('vocabSpeakFront')?.addEventListener('click', () => speech(details.word));
    $('vocabPrevious')?.addEventListener('click', () => {
      if (flashSession.index > 0) flashSession.index -= 1;
      flashSession.flipped = false; renderFlashcard();
    });
    $('vocabNext')?.addEventListener('click', () => advanceFlashcard());
    $('vocabRestart')?.addEventListener('click', () => { createFlashSession(); renderFlashcard(); });
    host.querySelectorAll('[data-vocab-rating]').forEach((button) => button.addEventListener('click', () => rateFlashcard(button.dataset.vocabRating)));
    host.querySelectorAll('[data-vocab-mode]').forEach((button) => button.addEventListener('click', () => switchMode(button.dataset.vocabMode)));
  }

  function rateFlashcard(rating) {
    const id = flashSession?.queue?.[flashSession.index];
    const entry = allEntries().find((item) => entryId(item) === id);
    if (!entry) return;
    saveProgress(entry, rating);
    api()?.recordSkillResult?.('wortschatz', rating !== 'again');
    if (rating === 'again' && (flashSession.repeatCounts[id] || 0) < 1) {
      flashSession.repeatCounts[id] = 1;
      flashSession.queue.splice(Math.min(flashSession.index + 4, flashSession.queue.length), 0, id);
    }
    flashSession.rated += 1;
    advanceFlashcard();
  }

  function advanceFlashcard() {
    if (!flashSession) return;
    if (flashSession.index < flashSession.queue.length - 1) {
      flashSession.index += 1;
      flashSession.flipped = false;
      renderFlashcard();
      renderSummary();
    } else {
      renderFlashComplete();
    }
  }

  function renderFlashComplete() {
    const host = $('ankiStudyArea');
    if (!host) return;
    const progress = studyProgress();
    const rated = flashSession?.rated || 0;
    host.innerHTML =
      '<div class="vocab-session-complete"><div class="vocab-complete-icon">✓</div><span class="vocab-mode-kicker">FLASHCARDS · HOÀN THÀNH</span>' +
      '<h2>Đã xem hết phiên thẻ ghi nhớ</h2><p>Bạn đã tự đánh giá ' + rated + ' thẻ. Những thẻ chưa nhớ được sẽ quay lại sau và được ưu tiên ôn sớm.</p>' +
      '<div class="vocab-complete-stats"><div><b>' + (progress.correctAnswers || 0) + '</b><span>Lượt nhớ đúng</span></div><div><b>' + Object.keys(progress.cards || {}).length + '</b><span>Thẻ đã chạm tới</span></div></div>' +
      '<button class="btn primary" id="vocabRestart">Học 10 thẻ tiếp theo</button><button class="btn" id="vocabGoLearn">Luyện nhớ bằng câu hỏi →</button></div>';
    $('vocabRestart')?.addEventListener('click', () => { createFlashSession(); renderFlashcard(); });
    $('vocabGoLearn')?.addEventListener('click', () => switchMode('learn'));
    renderSummary();
  }

  function createQuizSession() {
    const pool = filteredEntries().filter((entry) => hasGermanWord(entry) && hasEnglishMeaning(entry));
    const progress = studyProgress();
    const now = Date.now();
    const sorted = [...pool].sort((a, b) => {
      const pa = engine().progressOf(progress, entryId(a));
      const pb = engine().progressOf(progress, entryId(b));
      const scoreA = (!pa.seen ? -1e12 : (Number(pa.dueAt) || 0) - now) + (Number(pa.incorrect) || 0) * -86400000;
      const scoreB = (!pb.seen ? -1e12 : (Number(pb.dueAt) || 0) - now) + (Number(pb.incorrect) || 0) * -86400000;
      return scoreA - scoreB;
    });
    const due = sorted.filter((entry) => {
      const p = engine().progressOf(progress, entryId(entry));
      return p.seen && Number(p.dueAt) <= now;
    });
    const fresh = shuffle(sorted.filter((entry) => !engine().progressOf(progress, entryId(entry)).seen));
    const known = shuffle(sorted.filter((entry) => {
      const p = engine().progressOf(progress, entryId(entry));
      return p.seen && Number(p.dueAt) > now;
    }));
    const selected = [...due, ...fresh, ...known].slice(0, 12);
    const queue = [];
    selected.forEach((entry) => {
      let question = engine().makeQuestion(entry, pool, 'mixed');
      if (!question) question = engine().makeQuestion(entry, pool, 'meaning');
      if (question) queue.push(question);
    });
    return { queue, index: 0, score: 0, answered: 0, selected: {}, repeats: {}, finished: false, startedAt: Date.now() };
  }

  function renderQuiz() {
    const host = $('ankiStudyArea');
    if (!host) return;
    const session = quizSession;
    if (!session || !session.queue.length) {
      host.innerHTML = '<div class="vocab-empty">Bộ lọc hiện tại chưa đủ mục có nghĩa để tạo câu hỏi. Hãy chọn cấp độ khác.</div>';
      return;
    }
    if (session.finished || session.index >= session.queue.length) {
      renderQuizComplete();
      return;
    }
    const question = session.queue[session.index];
    const chosen = session.selected[session.index];
    const answered = chosen !== undefined;
    const entry = allEntries().find((item) => entryId(item) === question.sourceEntryId);
    const completed = session.answered;
    host.innerHTML =
      '<div class="vocab-study-top"><div><span class="vocab-mode-kicker">LEARN MODE · LUYỆN NHỚ</span><h3>Đừng đoán theo mặt chữ — hãy nhớ nghĩa</h3></div>' +
      '<div class="vocab-counter">' + Math.min(session.index + 1, session.queue.length) + ' / ' + session.queue.length + '</div></div>' +
      '<div class="progress vocab-progress"><i style="width:' + (completed / Math.max(session.queue.length, 1) * 100) + '%"></i></div>' +
      '<div class="vocab-question-card"><div class="vocab-question-kind">' + esc(question.promptLabel) + ' · ' + esc(entry?.level || '') + '</div>' +
        '<h2>' + esc(question.prompt) + '</h2>' +
        (question.explanation.ipa ? '<div class="vocab-question-ipa">/' + esc(question.explanation.ipa) + '/</div>' : '') +
        '<div class="vocab-question-options">' + question.options.map((option, index) => {
          let status = '';
          if (answered && index === question.answerIndex) status = ' is-correct';
          if (answered && index === chosen && chosen !== question.answerIndex) status = ' is-wrong';
          return '<button class="vocab-answer-option' + status + '" data-vocab-answer="' + index + '" ' + (answered ? 'disabled' : '') + '>' +
            '<span class="vocab-option-key">' + (index + 1) + '</span><span>' + esc(option) + '</span>' +
            (answered && index === question.answerIndex ? '<span class="vocab-option-mark">✓</span>' : '') +
            (answered && index === chosen && chosen !== question.answerIndex ? '<span class="vocab-option-mark">✕</span>' : '') +
          '</button>';
        }).join('') + '</div>' +
        (!answered ? '<button class="vocab-dont-know" id="vocabDontKnow" type="button">? Không biết đáp án</button>' : '') +
        (answered ? renderQuizFeedback(question, chosen) : '<p class="vocab-question-hint">Chọn một đáp án. Phản hồi và giải thích sẽ xuất hiện ngay sau lựa chọn của bạn.</p>') +
        (answered ? '<button class="btn primary vocab-next-question" id="vocabQuestionNext">Câu tiếp theo →</button>' : '') +
      '</div>';
    host.querySelectorAll('[data-vocab-answer]').forEach((button) => button.addEventListener('click', () => answerQuiz(Number(button.dataset.vocabAnswer))));
    $('vocabDontKnow')?.addEventListener('click', () => answerQuiz(-1));
    $('vocabQuestionNext')?.addEventListener('click', nextQuizQuestion);
  }

  function renderQuizFeedback(question, chosen) {
    const correct = chosen === question.answerIndex;
    const detail = question.explanation;
    const chosenText = chosen === -1 ? 'Không biết' : question.options[chosen];
    return '<div class="vocab-feedback ' + (correct ? 'is-correct' : 'is-wrong') + '" aria-live="polite">' +
      '<div class="vocab-feedback-title"><span class="vocab-feedback-symbol">' + (correct ? '✓' : '✕') + '</span><div><b>' + (correct ? 'Chính xác!' : 'Chưa đúng — hãy ghi nhớ đáp án này') + '</b>' +
      '<small>' + (correct ? 'Tốt! Bạn đã truy xuất đúng kiến thức.' : 'Bạn chọn: ' + esc(chosenText) + '. Đáp án đúng được đánh dấu màu xanh.') + '</small></div></div>' +
      '<div class="vocab-feedback-answer"><span>Đáp án đúng</span><b>' + esc(question.answer) + '</b></div>' +
      renderCardExplanation(allEntries().find((item) => entryId(item) === question.sourceEntryId), true) +
      '</div>';
  }

  function answerQuiz(choice) {
    const session = quizSession;
    if (!session) return;
    const question = session.queue[session.index];
    if (!question || session.selected[session.index] !== undefined) return;
    session.selected[session.index] = choice;
    session.answered += 1;
    const correct = choice === question.answerIndex;
    if (correct) session.score += 1;
    const entry = allEntries().find((item) => entryId(item) === question.sourceEntryId);
    if (entry) {
      saveProgress(entry, correct ? 'good' : 'again');
      const feedbackText = 'Đáp án: ' + question.answer + '. Nghĩa: ' + question.explanation.primaryMeaning +
        '. Ví dụ: ' + (question.explanation.examples[0]?.de || '') + ' / ' + (question.explanation.examples[0]?.en || '');
      if (correct) api()?.recordSkillResult?.('wortschatz', true);
      else api()?.addMistake?.(question.id, question.prompt, question.answer, feedbackText, 'vocabulary', 'wortschatz');
      api()?.saveState?.();
    }
    if (!correct && !question.repeated && !session.repeats[question.sourceEntryId]) {
      session.repeats[question.sourceEntryId] = 1;
      const repeat = { ...question, repeated: true };
      session.queue.splice(Math.min(session.index + 4, session.queue.length), 0, repeat);
    }
    renderQuiz();
    renderSummary();
  }

  function nextQuizQuestion() {
    if (!quizSession) return;
    quizSession.index += 1;
    if (quizSession.index >= quizSession.queue.length) quizSession.finished = true;
    renderQuiz();
  }

  function renderQuizComplete() {
    const host = $('ankiStudyArea');
    if (!host || !quizSession) return;
    const session = quizSession;
    const accuracy = session.answered ? Math.round(session.score / session.answered * 100) : 0;
    host.innerHTML =
      '<div class="vocab-session-complete"><div class="vocab-complete-icon">✓</div><span class="vocab-mode-kicker">LEARN MODE · KẾT QUẢ</span>' +
      '<h2>Hoàn thành phiên luyện nhớ</h2><p>Bạn trả lời đúng ' + session.score + ' / ' + session.answered + ' lượt (' + accuracy + '%). Thẻ trả lời sai đã được đưa vào lịch ôn và có thể xuất hiện lại.</p>' +
      '<div class="vocab-complete-stats"><div><b>' + session.score + '</b><span>Đúng</span></div><div><b>' + (session.answered - session.score) + '</b><span>Cần ôn thêm</span></div></div>' +
      '<button class="btn primary" id="vocabQuizAgain">Luyện phiên mới</button><button class="btn" id="vocabQuizFlash">Ôn bằng thẻ ghi nhớ →</button></div>';
    $('vocabQuizAgain')?.addEventListener('click', () => { quizSession = createQuizSession(); renderQuiz(); });
    $('vocabQuizFlash')?.addEventListener('click', () => switchMode('flashcards'));
    renderSummary();
  }

  function renderLibrary() {
    const host = $('ankiList');
    if (!host) return;
    const entries = filteredEntries();
    const visible = entries.slice(0, visibleLimit);
    host.innerHTML =
      '<div class="vocab-library-heading"><div><h3>Tra cứu thư viện từ vựng</h3><p>' + entries.length.toLocaleString('vi-VN') + ' kết quả · chọn một mục để học thẻ đầy đủ</p></div></div>' +
      (visible.length ? visible.map((entry) => {
        const detail = engine().explanationOf(entry);
        const primary = detail.primaryMeaning || 'Chưa có nghĩa tiếng Anh trong nguồn';
        return '<article class="vocab-library-row"><div class="vocab-library-word"><b>' + esc(detail.word) + '</b><span>' + esc(detail.level) + ' · ' + esc(detail.pos.join(' / ')) + '</span></div>' +
          '<div class="vocab-library-meaning">' + esc(primary) + '</div>' +
          '<button class="btn small" data-vocab-open="' + esc(entryId(entry)) + '">Học thẻ này →</button></article>';
      }).join('') : '<div class="vocab-empty">Không tìm thấy từ phù hợp.</div>') +
      (visible.length < entries.length ? '<button class="btn vocab-more" id="vocabShowMore">Xem thêm 50 từ</button>' : '');
    host.querySelectorAll('[data-vocab-open]').forEach((button) => button.addEventListener('click', () => {
      createFlashSession(button.dataset.vocabOpen);
      switchMode('flashcards');
    }));
    $('vocabShowMore')?.addEventListener('click', () => { visibleLimit += 50; renderLibrary(); });
  }

  function switchMode(nextMode) {
    if (!['flashcards', 'learn', 'library'].includes(nextMode)) return;
    mode = nextMode;
    renderModeTabs();
    if (mode === 'flashcards') {
      if (!flashSession) createFlashSession();
      renderFlashcard();
    } else if (mode === 'learn') {
      if (!quizSession || quizSession.finished) quizSession = createQuizSession();
      renderQuiz();
    } else renderLibrary();
  }

  async function renderAnkiPage() {
    // Opening the vocabulary tab always starts at Flashcards, regardless of the last sub-mode.
    mode = 'flashcards';
    const host = $('ankiStudyArea');
    if (!host) return;
    if (!dataset) {
      host.innerHTML = '<div class="vocab-loading"><span class="vocab-spinner"></span><b>Đang tải 5.009 thẻ từ vựng…</b><p>Đang mở thư viện offline A1–B2+.</p></div>';
      try {
        await loadDataset();
      } catch (error) {
        host.innerHTML = '<div class="vocab-empty">' + esc(error.message) + '</div>';
        return;
      }
    }
    renderSummary();
    renderModeTabs();
    if (mode === 'flashcards') {
      if (!flashSession) createFlashSession();
      renderFlashcard();
    } else if (mode === 'learn') {
      if (!quizSession) quizSession = createQuizSession();
      renderQuiz();
    } else renderLibrary();
  }

  function bindControls() {
    const search = $('ankiSearch');
    const level = $('ankiLevelFilter');
    const pos = $('ankiPosFilter');
    if (search) search.addEventListener('input', () => {
      searchText = search.value.trim().toLocaleLowerCase();
      visibleLimit = 50;
      if (mode !== 'library') switchMode('library');
      else renderLibrary();
    });
    if (level) level.addEventListener('change', () => {
      levelFilter = level.value;
      visibleLimit = 50;
      flashSession = null; quizSession = null;
      if (dataset) {
        if (mode === 'flashcards') { createFlashSession(); renderFlashcard(); }
        if (mode === 'learn') { quizSession = createQuizSession(); renderQuiz(); }
        if (mode === 'library') renderLibrary();
      }
    });
    if (pos) pos.addEventListener('change', () => {
      posFilter = pos.value;
      visibleLimit = 50;
      flashSession = null; quizSession = null;
      if (dataset) {
        if (mode === 'flashcards') { createFlashSession(); renderFlashcard(); }
        if (mode === 'learn') { quizSession = createQuizSession(); renderQuiz(); }
        if (mode === 'library') renderLibrary();
      }
    });
    document.querySelectorAll('[data-vocab-mode]').forEach((button) =>
      button.addEventListener('click', () => switchMode(button.dataset.vocabMode))
    );
  }

  function handleKeyboard(event) {
    const page = $('vocabularyPage');
    if (!page || page.classList.contains('hide')) return;
    const target = event.target;
    if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
    if (mode === 'flashcards' && flashSession) {
      if (event.code === 'Space') {
        event.preventDefault();
        if (!flashSession.flipped) { flashSession.flipped = true; renderFlashcard(); }
        else advanceFlashcard();
      } else if (event.key === 'ArrowRight') advanceFlashcard();
      else if (event.key === 'ArrowLeft' && flashSession.index > 0) {
        flashSession.index -= 1; flashSession.flipped = false; renderFlashcard();
      } else if (flashSession.flipped && ['1', '2', '3', '4'].includes(event.key)) {
        rateFlashcard(({ '1':'again', '2':'hard', '3':'good', '4':'easy' })[event.key]);
      }
    } else if (mode === 'learn' && quizSession) {
      if (['1', '2', '3', '4'].includes(event.key) && quizSession.selected[quizSession.index] === undefined) {
        const button = document.querySelector('[data-vocab-answer="' + (Number(event.key) - 1) + '"]');
        button?.click();
      } else if (event.key === 'Enter' && quizSession.selected[quizSession.index] !== undefined) {
        $('vocabQuestionNext')?.click();
      }
    }
  }

  document.addEventListener('DOMContentLoaded', bindControls);
  document.addEventListener('keydown', handleKeyboard);
  window.renderAnkiPage = renderAnkiPage;
  window.startAnkiSession = () => { quizSession = createQuizSession(); switchMode('learn'); };
})();