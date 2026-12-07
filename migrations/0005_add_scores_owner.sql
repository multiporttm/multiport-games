ALTER TABLE scores ADD COLUMN owner TEXT;

CREATE INDEX IF NOT EXISTS idx_scores_game_owner ON scores (game, owner);
