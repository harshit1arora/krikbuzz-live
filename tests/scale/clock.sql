-- Lab only. The immutable row survives later commentary updates on balls.
CREATE TABLE IF NOT EXISTS lab_commits(match_id text, seq int, PRIMARY KEY(match_id,seq));
CREATE OR REPLACE FUNCTION lab_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO lab_commits VALUES(NEW.match_id,NEW.seq);
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER lab_record AFTER INSERT ON balls FOR EACH ROW EXECUTE FUNCTION lab_record();
