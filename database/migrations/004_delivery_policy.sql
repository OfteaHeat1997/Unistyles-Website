-- DEC-001. Preserve historical zone IDs. Only classify the named neighborhoods.
UPDATE delivery_zones SET is_active=false WHERE slug IN ('zone-1-centro','zone-2-east','zone-3-west-north');
INSERT INTO delivery_zones (slug, name, fee, free_threshold, estimated_days, color, sort_order, neighborhoods) VALUES
('near','Nearby',10,100,'2–3 days','#267154',1,'[{"name":"Santa María"}]'),
('far','Further away',20,100,'2–3 days','#a45719',2,'[{"name":"Montaña"},{"name":"Punta"},{"name":"Suaz"}]')
ON CONFLICT (slug) DO NOTHING;
INSERT INTO settings (key,value) VALUES ('free_delivery_threshold','100')
ON CONFLICT (key) DO UPDATE SET value=excluded.value WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key='dispatch_policy');
