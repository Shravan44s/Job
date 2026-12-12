-- Phase 4: AI tailoring with Claude.
-- tailor_engine records which tailor produced resumes.content; ai_report keeps what happened on
-- the AI path (model, attempts, guardrail issues or the error) so the UI can explain a fallback.
alter table public.resumes
  add column tailor_engine text not null default 'heuristic'
    constraint resumes_tailor_engine_check check (tailor_engine in ('heuristic', 'claude')),
  add column ai_report jsonb;
