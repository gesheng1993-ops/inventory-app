-- ============================================================
-- 逃跑抄手 · 积分接龙 — 编辑功能迁移(为事件表增加编辑历史字段)
-- 在 Supabase SQL Editor 中执行,可重复执行(幂等)
-- ============================================================

ALTER TABLE points_events ADD COLUMN IF NOT EXISTS edit_log JSONB NOT NULL DEFAULT '[]'::jsonb;
