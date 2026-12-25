import type { Pool, PoolClient } from 'pg'

// Expire only a contiguous prefix. Never remove data needed by pending insights.
// Batches cap write volume, including on restart after a long outage.
export async function pruneSimulation(db: Pool | PoolClient) {
  const result = await db.query(`
 WITH bounds AS (
  SELECT m.id, LEAST(m.current_cycle,
   (SELECT min(b.cycle) FROM balls b WHERE b.match_id=m.id AND b.created_at>=now()-interval '72 hours'),
   (SELECT min((o.payload->>'cycle')::int) FROM outbox o WHERE o.match_id=m.id AND o.sent_at IS NULL
    AND o.kind IN ('commentary','innings_closed','ball'))
  ) AS cutoff
  FROM matches m WHERE m.id IN ('demo','practice')
 ), victims AS (
  SELECT b.match_id,b.seq FROM balls b JOIN bounds w ON w.id=b.match_id
  WHERE b.cycle<w.cutoff AND b.created_at<now()-interval '72 hours'
  ORDER BY b.seq LIMIT 1000
 ), expired AS (
  DELETE FROM balls b USING victims v WHERE b.match_id=v.match_id AND b.seq=v.seq RETURNING 1
 ), processed AS (
  DELETE FROM outbox WHERE id IN (
   SELECT o.id FROM outbox o JOIN bounds w ON w.id=o.match_id
   WHERE o.sent_at<now()-interval '72 hours' AND o.created_at<now()-interval '72 hours'
   AND (o.payload->>'cycle')::int<w.cutoff LIMIT 3000
  ) RETURNING 1
 )
 SELECT (SELECT count(*)::int FROM expired) AS deliveries,(SELECT count(*)::int FROM processed) AS events`)
  return result.rows[0] as { deliveries: number; events: number }
}
