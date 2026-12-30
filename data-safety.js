(() => {
  'use strict';

  const CURRENT_SCHEMA_VERSION = 8;

  function readJSON(storage, key) {
    try {
      const raw = storage.getItem(key);
      if (raw === null) return { status: 'missing', raw: null, value: null };
      try {
        return { status: 'ok', raw, value: JSON.parse(raw) };
      } catch (error) {
        return { status: 'invalid', raw, value: null, error };
      }
    } catch (error) {
      return { status: 'unavailable', raw: null, value: null, error };
    }
  }

  function validateBackup(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { ok: false, reason: 'Tệp phải chứa một đối tượng JSON.' };
    }
    const version = Number(candidate.schemaVersion ?? candidate.version ?? 0);
    if (version && (!Number.isInteger(version) || version < 1 || version > CURRENT_SCHEMA_VERSION)) {
      return { ok: false, reason: `Phiên bản dữ liệu ${version} không được hỗ trợ.` };
    }
    if (!Array.isArray(candidate.completed) || !Array.isArray(candidate.reviews)) {
      return { ok: false, reason: 'Thiếu danh sách completed hoặc reviews.' };
    }
    if (candidate.completed.some((value) => !Number.isInteger(value) || value < 0)) {
      return { ok: false, reason: 'Danh sách bài hoàn thành có dữ liệu không hợp lệ.' };
    }
    if (candidate.reviews.some((item) => !item || typeof item !== 'object' || Array.isArray(item) || (typeof item.id !== 'string' && typeof item.prompt !== 'string' && typeof item.title !== 'string'))) {
      return { ok: false, reason: 'Danh sách ôn tập chứa bản ghi không hợp lệ.' };
    }
    if (candidate.mistakes !== undefined && !Array.isArray(candidate.mistakes)) {
      return { ok: false, reason: 'Danh sách lỗi sai không hợp lệ.' };
    }
    if (candidate.studyDays !== undefined && (!Array.isArray(candidate.studyDays) || candidate.studyDays.some((day) => typeof day !== 'string'))) {
      return { ok: false, reason: 'Lịch ngày học không hợp lệ.' };
    }
    if (candidate.stats !== undefined && (!candidate.stats || typeof candidate.stats !== 'object' || Array.isArray(candidate.stats))) {
      return { ok: false, reason: 'Thống kê học tập không hợp lệ.' };
    }
    if (candidate.phase2 !== undefined && candidate.phase2 !== null && (typeof candidate.phase2 !== 'object' || Array.isArray(candidate.phase2))) {
      return { ok: false, reason: 'Dữ liệu đọc/viết không hợp lệ.' };
    }
    const hasKnownMetadata = Boolean(version) || [
      'startedAt', 'placement', 'diag', 'mistakes', 'stats', 'theme', 'lessonProgress',
      'activeLesson', 'activeStep', 'activeLessonId', 'lessonSession', 'diagnosticSession',
      'studyDays', 'streak', 'phase2', 'completedLessonIds'
    ].some((key) => Object.prototype.hasOwnProperty.call(candidate, key));
    if (!hasKnownMetadata) {
      return { ok: false, reason: 'Tệp JSON quá rỗng hoặc không phải bản sao lưu Deutsch Coach.' };
    }
    return { ok: true, reason: '' };
  }

  function writeJSON(storage, key, value) {
    try {
      const serialized = JSON.stringify(value);
      storage.setItem(key, serialized);
      return { ok: true, serialized };
    } catch (error) {
      return { ok: false, error };
    }
  }

  window.DeutschCoachDataSafety = Object.freeze({ readJSON, validateBackup, writeJSON, CURRENT_SCHEMA_VERSION });
})();