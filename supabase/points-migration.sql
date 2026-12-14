-- ============================================================
-- 逃跑抄手 · 积分接龙 — 数据库迁移脚本(独立表,不动库存表)
-- 在 Supabase SQL Editor 中执行,可重复执行(幂等)
-- ============================================================

-- ---------- 员工花名册 ----------
CREATE TABLE IF NOT EXISTS points_employees (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    store TEXT NOT NULL DEFAULT '总店',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deactivated_at TIMESTAMPTZ
);

-- ---------- 积分事件(单一事实来源 + 审计历史) ----------
CREATE TABLE IF NOT EXISTS points_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employee_name TEXT NOT NULL,
    store TEXT NOT NULL DEFAULT '总店',
    occurrence_date DATE NOT NULL,
    month TEXT NOT NULL,                 -- 'YYYY-MM'(北京时间),用于月度归档/统计
    rule_key TEXT NOT NULL,
    rule_name TEXT NOT NULL,
    score NUMERIC NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    red_line BOOLEAN NOT NULL DEFAULT FALSE,
    operator TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
    revoke_reason TEXT DEFAULT '',
    revoked_at TIMESTAMPTZ,
    idempotency_key TEXT UNIQUE,         -- 幂等键,防重复提交/重试
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_points_events_month ON points_events(month);
CREATE INDEX IF NOT EXISTS idx_points_events_employee ON points_events(employee_name);
CREATE INDEX IF NOT EXISTS idx_points_events_status ON points_events(status);

-- ---------- RLS:与库存表一致(内部信任,allow_all) ----------
ALTER TABLE points_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE points_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all" ON points_employees;
DROP POLICY IF EXISTS "allow_all" ON points_events;
CREATE POLICY "allow_all" ON points_employees FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "allow_all" ON points_events FOR ALL USING (true) WITH CHECK (true);

-- ============================================================
-- 种子数据(幂等)
-- ============================================================

-- 8 名员工
INSERT INTO points_employees (name, store, sort_order) VALUES
('小川', '总店', 1),
('饭饭', '总店', 2),
('小羊腿', '总店', 3),
('周军', '总店', 4),
('老张', '总店', 5),
('湛湛', '总店', 6),
('夏夏', '总店', 7),
('曹阿姨', '总店', 8)
ON CONFLICT (name) DO NOTHING;

-- 2026年12月历史事件(11 条,幂等)
INSERT INTO points_events
  (employee_name, store, occurrence_date, month, rule_key, rule_name, score, description, red_line, operator, idempotency_key)
VALUES
('曹阿姨', '总店', '2026-12-03', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏筷子',               false, '曹阿姨', 'seed-dec2026-01'),
('湛湛',   '总店', '2026-12-04', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏椰子饮料',           false, '湛湛',   'seed-dec2026-02'),
('小川',   '总店', '2026-12-04', '2026-12', 'appeal_bad_review', '中差评申诉成功',        3, '差评申诉成功',          false, '小川',   'seed-dec2026-03'),
('小川',   '总店', '2026-12-05', '2026-12', 'appeal_bad_review', '中差评申诉成功',        3, '中评申诉成功',          false, '小川',   'seed-dec2026-04'),
('曹阿姨', '总店', '2026-12-07', '2026-12', 'quality_issue',     '汤沫问题',             -5, '汤沫问题(非红线)',     false, '曹阿姨', 'seed-dec2026-05'),
('湛湛',   '总店', '2026-12-08', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏生抄手，打包未检查', false, '湛湛',   'seed-dec2026-06'),
('老张',   '总店', '2026-12-08', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏一份生抄手',         false, '老张',   'seed-dec2026-07'),
('夏夏',   '总店', '2026-12-10', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏餐具',               false, '夏夏',   'seed-dec2026-08'),
('夏夏',   '总店', '2026-12-10', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '再次漏餐具',           false, '夏夏',   'seed-dec2026-09'),
('夏夏',   '总店', '2026-12-11', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏豆腐',               false, '夏夏',   'seed-dec2026-10'),
('小川',   '总店', '2026-12-13', '2026-12', 'miss_item',        '漏放(含整份餐品)',      -2, '漏加肉',               false, '小川',   'seed-dec2026-11')
ON CONFLICT (idempotency_key) DO NOTHING;
