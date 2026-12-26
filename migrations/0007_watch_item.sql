-- Watch collection (editable name + estimated value in SAR)
CREATE TABLE IF NOT EXISTS "WatchItem" (
  "id" INTEGER PRIMARY KEY NOT NULL,
  "tray" INTEGER NOT NULL,
  "slot" INTEGER NOT NULL,
  "brand" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "ref" TEXT,
  "specs" TEXT,
  "estSar" INTEGER NOT NULL,
  "confidence" TEXT NOT NULL,
  "note" TEXT
);
CREATE INDEX IF NOT EXISTS "WatchItem_tray_slot_idx" ON "WatchItem" ("tray", "slot");

INSERT OR IGNORE INTO "WatchItem" ("id","tray","slot","brand","model","ref","specs","estSar","confidence","note") VALUES
 (1,1,1,'Rolex','Oyster Perpetual — Celebration (turquoise)','124300 (41mm)?','Turquoise ''Celebration'' bubble dial, smooth bezel, Oyster bracelet',82500,'medium','Confirm case size (36 vs 41)'),
 (2,1,2,'Rolex','Oyster Perpetual — Blue','124300 (41mm)?','Bright blue dial, smooth bezel, Oyster bracelet',30938,'medium','Confirm case size'),
 (3,1,3,'Rolex','Yacht-Master 40 — Rolesium','126622','Platinum bezel, rhodium/grey dial, Oyster bracelet',49688,'high',NULL),
 (4,1,4,'Rolex','Datejust — silver Roman dial','126334 (41mm)?','Silver dial, Roman numerals, fluted bezel, Jubilee bracelet',42188,'medium','Confirm 36 vs 41mm'),
 (5,1,5,'Rolex','Submariner Date — ''Starbucks''','126610LV','Green Cerachrom bezel, black dial, 41mm, Oyster bracelet',59063,'high',NULL),
 (6,1,6,'Jaeger-LeCoultre','Reverso — skeleton / tourbillon','confirm','Rectangular reversible case, open-worked movement, leather strap',150000,'low','Exact model needed — value varies hugely'),
 (7,2,1,'Rolex','Explorer II — black','226570','42mm, black dial, orange 24h hand, Oyster bracelet',36563,'high',NULL),
 (8,2,2,'Rolex','Datejust / OP — champagne textured dial','confirm','Champagne/gold textured dial, smooth bezel, Oyster bracelet',41250,'low','Confirm exact model & dial'),
 (9,2,3,'Rolex','GMT-Master II — ''Batman''','126710BLNR','Blue/black Cerachrom bezel, Jubilee bracelet',62813,'high',NULL),
 (10,2,4,'Rolex','Datejust / Day-Date — green palm dial','confirm','Green palm-motif dial, fluted white-gold bezel',97500,'low','Datejust vs Day-Date 40 (President?)'),
 (11,2,5,'Rolex','Cosmograph Daytona — white ''Panda''','116500LN','White dial, black ceramic bezel, Oyster bracelet',121875,'high',NULL),
 (12,2,6,'Rolex','GMT-Master II — ''Pepsi''','126710BLRO','Red/blue Cerachrom bezel, Jubilee bracelet',75000,'high',NULL),
 (13,2,7,'Audemars Piguet','Royal Oak — Perpetual Calendar (blue)','26574ST?','Steel, blue Grande Tapisserie dial, perpetual calendar + moonphase',562500,'medium','Confirm ref/complication'),
 (14,2,8,'Rolex','Oyster Perpetual — green dial','confirm','Green dial, smooth bezel, Oyster bracelet',31875,'low','Dark green non-standard for OP — confirm'),
 (15,2,9,'Rolex','Yacht-Master 42 — black','226659 WG / 226627 Ti?','42mm, black Cerachrom bezel, black dial',88125,'low','White gold vs RLX titanium'),
 (16,2,10,'Rolex','Oyster Perpetual — mint/green','124300 (41mm)?','Pastel mint-green dial, smooth bezel, Oyster bracelet',32813,'medium','Confirm case size'),
 (17,2,11,'Rolex','Oyster Perpetual — black','124300 (41mm)?','Black dial, smooth bezel, Oyster bracelet',30938,'low','Confirm (OP 41 vs Milgauss)'),
 (18,2,12,'Rolex','GMT-Master II','confirm','GMT bezel, Jubilee bracelet (partly out of frame)',65625,'low','Confirm bezel colour/ref');
