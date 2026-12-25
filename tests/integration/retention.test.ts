import { test, expect } from 'vitest'
import { connectDatabase } from '@krikbuzz/database'
import { settings } from '@krikbuzz/config'
import { pruneSimulation } from '../../apps/worker/src/retention'
test('72h cleanup stops at in-flight and active cycles, keeps unrelated and recent history', async () => {
  const { pool } = connectDatabase(settings().DATABASE_URL)
  const c = await pool.connect()
  try {
    await c.query(`begin;
 create temp table matches(id text,current_cycle int);
 create temp table balls(match_id text,cycle int,seq int,created_at timestamptz);
 create temp table outbox(id serial, match_id text,kind text,payload jsonb,created_at timestamptz,sent_at timestamptz);
 insert into matches values('demo',6),('practice',1),('other',6);
 insert into balls select id,i,i,now()-interval '4 days' from matches cross join generate_series(1,5)i;
 insert into balls values('demo',5,6,now()-interval '72 hours');
 insert into outbox(match_id,kind,payload,created_at,sent_at) values
 ('demo','commentary','{"cycle":3}',now()-interval '4 days',null),
 ('demo','ball','{"cycle":1}',now()-interval '4 days',now()-interval '4 days'),
 ('demo','ball','{"cycle":2}',now()-interval '4 days',now())`)
    expect(await pruneSimulation(c)).toEqual({ deliveries: 2, events: 1 })
    expect(await pruneSimulation(c)).toEqual({ deliveries: 0, events: 0 })
    await c.query('update outbox set sent_at=now() where sent_at is null')
    expect(await pruneSimulation(c)).toEqual({ deliveries: 2, events: 0 })
    expect(
      (await c.query("select seq from balls where match_id='demo' order by seq")).rows,
    ).toEqual([{ seq: 5 }, { seq: 6 }])
  } finally {
    await c.query('rollback')
    c.release()
    await pool.end()
  }
})
