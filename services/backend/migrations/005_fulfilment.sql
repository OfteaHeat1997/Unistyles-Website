-- Operational defaults. No pickup or delivery windows are published until configured.
INSERT INTO settings(key,value) VALUES ('dispatch_policy',
 '{"address":"Kaya Rakeliou 60, Schelpwijk, Curaçao","cutoff":"16:00","leadDays":1}')
ON CONFLICT DO NOTHING;
INSERT INTO delivery_zones(slug,name,fee,estimated_days,sort_order,neighborhoods)
VALUES ('bandabou','Bandabou',30,'Friday afternoons',3,'[]') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS service_holidays (day date PRIMARY KEY);
CREATE TABLE IF NOT EXISTS weekly_routes (
  id serial PRIMARY KEY, area text NOT NULL, weekday int NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  window_label text NOT NULL, capacity int NOT NULL CHECK(capacity BETWEEN 1 AND 100),
  active boolean NOT NULL DEFAULT true, UNIQUE(area,weekday,window_label)
);
CREATE TABLE IF NOT EXISTS delivery_runs (
  id serial PRIMARY KEY, area text NOT NULL, day date NOT NULL, window_label text NOT NULL,
  capacity int NOT NULL CHECK (capacity BETWEEN 1 AND 100), closed boolean NOT NULL DEFAULT false,
  UNIQUE (area, day, window_label)
);
ALTER TABLE delivery_runs DROP CONSTRAINT IF EXISTS delivery_runs_area_check;
ALTER TABLE delivery_runs ADD COLUMN IF NOT EXISTS finished_at timestamptz,
 ADD COLUMN IF NOT EXISTS driver_id uuid REFERENCES users, ADD COLUMN IF NOT EXISTS retry_cost numeric DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS logistics_role text CHECK(logistics_role IN ('pack','driver'));
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS brand text, ADD COLUMN IF NOT EXISTS unit_cost numeric,
 ADD COLUMN IF NOT EXISTS verified boolean DEFAULT false, ADD COLUMN IF NOT EXISTS missing boolean DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'web';
CREATE TABLE IF NOT EXISTS shipping_notices (
 order_id uuid REFERENCES orders, kind text NOT NULL, run_id int NOT NULL,
 created_at timestamptz DEFAULT now(), result text DEFAULT 'pending', PRIMARY KEY(order_id,kind,run_id)
);
INSERT INTO settings(key,value) VALUES ('tracking','{}') ON CONFLICT DO NOTHING;
ALTER TABLE delivery_runs ADD COLUMN IF NOT EXISTS route_id int REFERENCES weekly_routes;

ALTER TABLE delivery_zones ADD COLUMN IF NOT EXISTS free_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS route_cutoff time;
ALTER TABLE delivery_runs ADD COLUMN IF NOT EXISTS departed_at timestamptz,
  ADD COLUMN IF NOT EXISTS km numeric, ADD COLUMN IF NOT EXISTS fuel numeric,
  ADD COLUMN IF NOT EXISTS minutes integer, ADD COLUMN IF NOT EXISTS expenses numeric;
WITH initial AS (
 INSERT INTO settings(key,value) VALUES ('bandabou_review','true') ON CONFLICT DO NOTHING RETURNING key
) UPDATE delivery_zones SET free_enabled=false WHERE slug='bandabou' AND EXISTS(SELECT FROM initial);

CREATE OR REPLACE VIEW run_calendar AS
SELECT r.id,r.area,r.day,r.window_label,r.capacity,r.route_id,r.closed AS paused,
  (r.closed OR r.finished_at IS NOT NULL OR h.day IS NOT NULL OR w.active=false) IS TRUE AS closed,
  h.day IS NOT NULL AS holiday, w.active AS recurring_active,
  CASE WHEN r.area='pickup' THEN s.value->>'address' END AS pickup_point,
  ((r.day-(s.value->>'leadDays')::int) + coalesce(z.route_cutoff,(s.value->>'cutoff')::time)) AT TIME ZONE 'America/Curacao' AS cutoff,r.departed_at,r.finished_at,r.driver_id
FROM delivery_runs r CROSS JOIN settings s LEFT JOIN delivery_zones z ON z.slug=r.area
LEFT JOIN service_holidays h ON h.day=r.day LEFT JOIN weekly_routes w ON w.id=r.route_id
WHERE s.key='dispatch_policy';

CREATE OR REPLACE FUNCTION expand_routes() RETURNS void LANGUAGE sql AS $$
  INSERT INTO delivery_runs(area,day,window_label,capacity,route_id)
  SELECT w.area,d.day,w.window_label,w.capacity,w.id FROM weekly_routes w
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Curacao')::date + n AS day FROM generate_series(1,90) n) d
  WHERE w.active AND extract(dow FROM d.day)=w.weekday
  AND NOT EXISTS (SELECT 1 FROM delivery_runs r WHERE r.area=w.area AND r.day=d.day AND r.window_label=w.window_label)
  ON CONFLICT DO NOTHING
$$;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS fulfilment text NOT NULL DEFAULT 'delivery',
  ADD COLUMN IF NOT EXISTS run_id int REFERENCES delivery_runs,
  ADD COLUMN IF NOT EXISTS reserved_until timestamptz,
  ADD COLUMN IF NOT EXISTS coupon_id uuid,
  ADD COLUMN IF NOT EXISTS handoff_code text,
  ADD COLUMN IF NOT EXISTS recipient text,
  ADD COLUMN IF NOT EXISTS exception text,
  ADD COLUMN IF NOT EXISTS customer_issue text,
  ADD COLUMN IF NOT EXISTS dispatch_decision text NOT NULL DEFAULT 'requested',
  ADD COLUMN IF NOT EXISTS appointment time,
  ADD COLUMN IF NOT EXISTS checkout_key uuid UNIQUE,
  ADD COLUMN IF NOT EXISTS packing_stage text,
  ADD COLUMN IF NOT EXISTS retry_fee numeric,
  ADD COLUMN IF NOT EXISTS retry_state text,
  ADD COLUMN IF NOT EXISTS priority int NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS reserved_variant boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS orders_run ON orders(run_id);
CREATE INDEX IF NOT EXISTS orders_expiry ON orders(reserved_until) WHERE reserved_until IS NOT NULL;

CREATE TABLE IF NOT EXISTS fulfilment_events (
  id bigserial PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  recorded_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL,
  payment text NOT NULL, scheduled date, slot text, exception text, issue text, recipient text
);
ALTER TABLE fulfilment_events ADD COLUMN IF NOT EXISTS decision text, ADD COLUMN IF NOT EXISTS appointment time;
ALTER TABLE fulfilment_events ADD COLUMN IF NOT EXISTS run_id integer,
  ADD COLUMN IF NOT EXISTS stage text, ADD COLUMN IF NOT EXISTS retry_fee numeric,
  ADD COLUMN IF NOT EXISTS retry_state text;
CREATE INDEX IF NOT EXISTS events_by_run ON fulfilment_events(run_id);
CREATE INDEX IF NOT EXISTS fulfilment_history ON fulfilment_events(order_id,id);
CREATE OR REPLACE FUNCTION prevent_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Delivery history is append-only';
END $$;
DROP TRIGGER IF EXISTS immutable_history ON fulfilment_events;
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON fulfilment_events
  FOR EACH ROW EXECUTE FUNCTION prevent_event_change();

CREATE OR REPLACE FUNCTION record_fulfilment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO fulfilment_events(order_id,status,payment,scheduled,slot,exception,issue,recipient,decision,appointment,run_id,stage,retry_fee,retry_state)
  VALUES(NEW.id,NEW.status,NEW.payment_status,NEW.delivery_date,NEW.delivery_time_slot,
         NEW.exception,NEW.customer_issue,NEW.recipient,NEW.dispatch_decision,NEW.appointment,coalesce(NEW.run_id,OLD.run_id),
         CASE WHEN TG_OP='INSERT' THEN 'received'
              WHEN NEW.status='processing' AND OLD.status='shipped' THEN 'failed'
              WHEN NEW.run_id IS NOT NULL AND NEW.run_id IS DISTINCT FROM OLD.run_id THEN 'rescheduled'
              WHEN NEW.status='processing' THEN NEW.packing_stage END, NEW.retry_fee,NEW.retry_state);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS record_delivery ON orders;
CREATE TRIGGER record_delivery AFTER INSERT OR UPDATE OF status,payment_status,run_id,exception,customer_issue,dispatch_decision,appointment,packing_stage,retry_state ON orders
  FOR EACH ROW EXECUTE FUNCTION record_fulfilment();

CREATE OR REPLACE FUNCTION check_run() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r run_calendar%ROWTYPE;
BEGIN
  IF NEW.status='cancelled' THEN
    NEW.reserved_until=NULL;
    IF OLD.coupon_id IS NOT NULL AND OLD.status <> 'cancelled' THEN
      UPDATE coupons SET times_used=greatest(0,times_used-1) WHERE id=OLD.coupon_id;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.payment_status='paid' THEN NEW.reserved_until=NULL; END IF;
  IF NEW.status='shipped' AND OLD.status='processing' AND NEW.fulfilment='delivery' THEN
    UPDATE delivery_runs SET departed_at=coalesce(departed_at,now()) WHERE id=NEW.run_id;
  END IF;
  IF NEW.status='processing' AND NEW.packing_stage='prepared' AND OLD.packing_stage IS NULL AND
     EXISTS (SELECT FROM order_items WHERE order_id=NEW.id AND (verified IS NOT TRUE OR missing)) THEN
     RAISE EXCEPTION 'Check all items before packing' USING ERRCODE='P4001';
  END IF;
  IF NEW.run_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' OR OLD.run_id IS DISTINCT FROM NEW.run_id THEN
    PERFORM 1 FROM delivery_runs WHERE id=NEW.run_id FOR UPDATE;
    SELECT * INTO r FROM run_calendar WHERE id=NEW.run_id;
    IF NOT FOUND OR r.closed OR r.departed_at IS NOT NULL OR r.cutoff<=clock_timestamp()
       OR (SELECT count(*) FROM orders WHERE run_id=r.id AND status <> 'cancelled')>=r.capacity
       OR r.area <> (CASE WHEN NEW.fulfilment='pickup' THEN 'pickup'
                    ELSE coalesce((SELECT slug FROM delivery_zones WHERE id=NEW.delivery_zone_id),'') END)
    THEN RAISE EXCEPTION 'Route unavailable' USING ERRCODE='P4001'; END IF;
    NEW.delivery_date=r.day;
    NEW.delivery_time_slot=r.window_label;
    IF r.area='pickup' THEN NEW.shipping_address=jsonb_set(NEW.shipping_address,'{street}',to_jsonb(r.pickup_point)); END IF;
    IF NEW.payment_status='pending' THEN NEW.reserved_until=least(NEW.reserved_until,r.cutoff); END IF;
  ELSIF NEW.payment_method<>'cod' AND NEW.payment_status='paid' AND OLD.payment_status<>'paid' AND
    EXISTS (SELECT 1 FROM run_calendar WHERE id=NEW.run_id AND (closed OR departed_at IS NOT NULL OR cutoff<=clock_timestamp())) THEN
    SELECT candidate.* INTO r FROM run_calendar candidate JOIN delivery_runs locked ON locked.id=candidate.id
      WHERE candidate.area=(SELECT area FROM delivery_runs WHERE id=NEW.run_id)
        AND NOT candidate.closed AND candidate.departed_at IS NULL AND candidate.cutoff>clock_timestamp()
        AND (candidate.day,candidate.window_label)>(NEW.delivery_date,NEW.delivery_time_slot)
        AND (SELECT count(*) FROM orders WHERE run_id=candidate.id AND status<>'cancelled')<candidate.capacity
      ORDER BY candidate.day,candidate.window_label LIMIT 1 FOR UPDATE OF locked SKIP LOCKED;
    NEW.dispatch_decision='requested';
    NEW.appointment=NULL;
    NEW.run_id=r.id;
    NEW.delivery_date=r.day;
    NEW.delivery_time_slot=r.window_label;
    NEW.exception=CASE WHEN r.id IS NULL THEN 'reschedule' ELSE 'rescheduled' END;
    IF r.area='pickup' THEN NEW.shipping_address=jsonb_set(NEW.shipping_address,'{street}',to_jsonb(r.pickup_point)); END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS enforce_run ON orders;
CREATE TRIGGER enforce_run BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION check_run();

-- Only record business fields. Never include a password, code, location or customer contact in the audit.
CREATE TABLE IF NOT EXISTS logistics_audit (
 id bigserial PRIMARY KEY, at timestamptz DEFAULT clock_timestamp(), actor text, entity text,
 record_key text, action text, before_state jsonb, after_state jsonb
);
CREATE OR REPLACE FUNCTION audit_logistics() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior jsonb=to_jsonb(OLD); current_row jsonb=to_jsonb(NEW);
BEGIN
 IF TG_TABLE_NAME='settings' AND coalesce(current_row,prior)->>'key' NOT IN ('dispatch_policy','free_delivery_threshold','tracking') THEN RETURN NULL; END IF;
 INSERT INTO logistics_audit(actor,entity,record_key,action,before_state,after_state)
 SELECT coalesce(nullif(current_setting('app.actor',true),''),'system'),TG_TABLE_NAME,
   coalesce(coalesce(current_row,prior)->>'id',coalesce(current_row,prior)->>'day',coalesce(current_row,prior)->>'key'),TG_OP,
   jsonb_object_agg(k,prior->k),jsonb_object_agg(k,current_row->k)
 FROM unnest(ARRAY['status','payment_status','packing_stage','dispatch_decision','appointment','run_id','priority',
 'exception','customer_issue','retry_state','retry_fee','verified','missing','fee','free_enabled','route_cutoff','is_active',
 'capacity','closed','active','driver_id','departed_at','finished_at','expenses','fuel','km','minutes','retry_cost','logistics_role','value']) k
 WHERE prior->k IS DISTINCT FROM current_row->k;
 RETURN NULL;
END $$;
DO $$ DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['orders','order_items','delivery_runs','weekly_routes','service_holidays','delivery_zones','settings','users'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS audit_dispatch ON %I',tab);
  EXECUTE format('CREATE TRIGGER audit_dispatch AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_logistics()',tab);
 END LOOP;
END $$;
DROP TRIGGER IF EXISTS audit_guard ON logistics_audit;
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE ON logistics_audit FOR EACH ROW EXECUTE FUNCTION prevent_event_change();
