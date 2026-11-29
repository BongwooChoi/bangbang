CREATE TABLE IF NOT EXISTS click_stats_meta (
  id integer PRIMARY KEY CHECK (id = 1),
  started_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO click_stats_meta (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS click_receipts (
  id uuid PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS click_receipts_received_at ON click_receipts(received_at);
CREATE TABLE IF NOT EXISTS click_daily (
  day date NOT NULL,
  placement text NOT NULL CHECK (placement IN ('list', 'detail')),
  page text NOT NULL CHECK (page IN ('home', 'share')),
  browser text NOT NULL CHECK (browser IN ('browser', 'in_app', 'standalone')),
  activation text NOT NULL CHECK (activation IN ('same_tab', 'new_tab')),
  clicks bigint NOT NULL CHECK (clicks >= 0),
  PRIMARY KEY (day, placement, page, browser, activation)
);
ALTER TABLE click_stats_meta ADD COLUMN IF NOT EXISTS funnel_started_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS funnel_visits (
  visit_id uuid PRIMARY KEY,
  first_seen timestamptz NOT NULL DEFAULT now(),
  entry_page text NOT NULL CHECK (entry_page IN ('home','share','guide','other')),
  browser text NOT NULL CHECK (browser IN ('browser','in_app','standalone')),
  ready boolean NOT NULL,
  detail_open boolean NOT NULL,
  exit_source text CHECK (exit_source IN ('recommendation','draw','list','map','detail'))
);
CREATE INDEX IF NOT EXISTS funnel_visits_first_seen ON funnel_visits(first_seen);
ALTER TABLE funnel_visits ADD COLUMN IF NOT EXISTS interacted boolean NOT NULL DEFAULT false;
ALTER TABLE click_stats_meta ADD COLUMN IF NOT EXISTS interaction_started_at timestamptz NOT NULL DEFAULT now();
