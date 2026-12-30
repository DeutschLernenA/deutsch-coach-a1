# Multi-user and adaptive learning — setup

## Selected identity model

Use Supabase Auth UUIDs as the canonical user IDs. Do not fingerprint hardware: browsers do not expose a reliable, stable hardware identifier, and fingerprinting is privacy-invasive. Anonymous sign-in gives each browser profile a separate UUID; users who need cross-device continuity should link that identity to an email/OAuth login. If multiple learners share one browser profile, provide an explicit profile switch/sign-in flow rather than assuming the device identifies a person.

## Required Supabase setup

1. Create a Supabase project on the free tier.
2. In Authentication settings, enable Anonymous Sign-Ins.
3. Run `supabase/migrations/0001_multi_user_adaptive_learning.sql` in SQL Editor.
4. Copy the Project URL and anon/publishable key into the app's public client configuration. Never use the service_role key in browser code or commit it to Git.
5. Configure Auth URL allow-list for the deployed site and local development URL.
6. Test two separate browser profiles and verify each receives a different `auth.uid()` and cannot read or modify the other's rows.

Supabase free tier has quotas and inactivity constraints that may change. Check the current dashboard before public launch. No backend is considered connected until the project URL/key are configured and live RLS tests pass.

## Per-user learning model

- `profiles`: display name and current estimated level.
- `learning_progress`: resumable app state, scoped to one authenticated user.
- `skill_metrics`: attempts, accuracy and response-time aggregates by skill and CEFR level.
- `question_history`: questions already seen, supporting non-repeating revision selection per user.
- `exam_attempts`: unit/revision/placement results and skill breakdowns.

The database policies bind every row to `auth.uid()`. Never trust a user_id supplied by the browser.

## Adaptive policy proposal

Use a rolling window (e.g. latest 20 scored items per skill) and combine:
- accuracy,
- response time relative to the question's expected range,
- delayed-retention performance in revision,
- confidence/“I don't know” responses,
- writing rubric scores.

A single fast answer must not trigger a level increase. Raise difficulty only after repeated evidence across multiple sessions and skills. If accuracy drops or delayed recall is weak, schedule targeted review and short prerequisite lessons.

Suggested initial thresholds (calibrate after collecting pilot data):
- 90%+ accuracy over at least 2 sessions: eligible for a modest difficulty increase.
- 70–89%: maintain level and mix familiar/new items.
- below 70% or weak delayed recall: remediate the relevant skill.
These are product heuristics, not validated psychometric cut scores or official CEFR placement rules.

## Unit tests and revision exams

Build each unit test from a tagged item bank with skill, CEFR level, learning objective, difficulty, source/license, and stable question ID. Sample without replacement within an exam; use `question_history` to avoid recently seen items across exams. Reuse is allowed after a configurable cooldown or when the pool is too small, but disclose it.

A unit exam should cover vocabulary/grammar plus Lesen, Hören and Schreiben. Writing needs a rubric and either human/teacher review or clearly labelled provisional automated feedback. Listening items should use licensed/own-recorded audio; browser speech synthesis is practice support, not a standardized listening test.

Public Goethe sample materials can inform task format and level descriptors. Do not bulk-copy copyrighted exam questions, recordings, answer keys or book content without permission. Prefer original tasks aligned to CEFR and cite/record source provenance.

## AI tutor boundary

ChatGPT Free cannot be embedded as a free API backend. ChatGPT subscription access is separate from API billing. The tutor UI can provide deterministic local explanations now, and later connect to a provider API through a server-side edge function with rate limits, safety controls and a user-supplied/billed API credential. Never put a secret API key in static browser JavaScript.

## Current implementation status

This migration and design establish the database contract only. They do not provision a Supabase project, configure credentials, or make the current static app multi-user by themselves. Front-end auth, profile onboarding, cloud sync, unit exam UI and adaptive scheduling must be implemented and tested against a configured project before claiming end-to-end support.
