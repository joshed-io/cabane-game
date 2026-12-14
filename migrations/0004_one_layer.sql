-- Keep the walking client's accounts and games and all placed objects.
DROP TABLE marks;
DROP INDEX things_ref;
DELETE FROM things WHERE json_extract(data,'$.place.room') IS NULL;
UPDATE things SET data=json_remove(data,'$.source','$.placed_by','$.note','$.requested','$.reply','$.content_at');

-- Old refs were unique per token. Keep the first binding on a collision.
WITH ranked AS (
  SELECT rowid AS rid, row_number() OVER (
    PARTITION BY world,json_extract(data,'$.ref') ORDER BY rowid
  ) AS n FROM things WHERE json_extract(data,'$.ref') IS NOT NULL
)
UPDATE things SET data=json_set(data,'$.ref',NULL) WHERE rowid IN (SELECT rid FROM ranked WHERE n>1);
CREATE UNIQUE INDEX things_ref ON things(world,json_extract(data,'$.ref'));

-- Start a fresh cursor history for the new event contract.
DELETE FROM events;
UPDATE worlds SET seq=0;
