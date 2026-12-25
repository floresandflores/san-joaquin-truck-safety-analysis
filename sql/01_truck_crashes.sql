-- STEP 1. Which crashes involved a truck?
-- Each crash is one row in `crashes`, but it can be several rows in `parties` (one per driver, parked car, pedestrian).
-- If two trucks were in the same crash, a plain JOIN would count it twice, so I use EXISTS to just ask "is there at least one?"
-- What I count as a truck: two-axle trucks, three-axle trucks, tank trucks and truck tractors. Pickups and vans do NOT count.
-- Caltrans leaves four-tire pickups and vans out of its truck counts too, so the two sources line up.

DROP VIEW IF EXISTS truck_crashes;
CREATE VIEW truck_crashes AS
SELECT c.*,
       CASE WHEN c.killed  > 0 THEN 'Fatal'
            WHEN EXISTS (SELECT 1 FROM injuries i WHERE i.crash_id = c.crash_id AND i.injury_level = 'Severe') THEN 'Severe injury'
            WHEN c.injured > 0 THEN 'Other injury'
            ELSE 'Property damage only' END AS severity
FROM crashes c
WHERE EXISTS (
    SELECT 1
    FROM parties p
    LEFT JOIN vehicle_types v ON v.vehicle_type_id = p.vehicle_type_id
    LEFT JOIN vehicle_types t ON t.vehicle_type_id = p.towed_type_id
    WHERE p.crash_id = c.crash_id
      AND (v.truck_role IN ('truck', 'large trailer')   -- the main vehicle is a truck or a big-rig trailer
           OR t.truck_role = 'truck')                   -- or the truck got written in the second vehicle slot
);

-- Severity is the WORST thing that happened in the crash. CASE stops at the first match, so the order matters here.

-- STEP 2. Keep only the crashes on the main lanes of Highway 99 or I-5 that I can place on the map.
-- I left out ramps and frontage roads, since the Caltrans truck counts only describe the main lanes.
-- If a crash sits more than a quarter mile from the highway it names, I treat the coordinate as bad and don't map it.
DROP TABLE IF EXISTS corridor_crashes;
CREATE TABLE corridor_crashes AS
SELECT crash_id, crash_date, year, month, hour, weekday, route, mile, CAST(mile AS INTEGER) AS segment,
       severity, killed, injured, collision_type, violation_code,
       -- Some values barely show up, so I group them to make each group big enough to read.
       CASE WHEN lighting LIKE 'Dark-street lights not%' THEN 'Dark, no working lights'
            WHEN lighting = 'Dark-no street lights'      THEN 'Dark, no working lights'
            WHEN lighting = 'Dark-street lights'         THEN 'Dark, street lights on'
            WHEN lighting = 'Dusk-dawn'                  THEN 'Dusk or dawn' ELSE lighting END AS lighting,
       CASE WHEN weather = 'Raining' THEN 'Rain' WHEN weather = 'Fog/visibility' THEN 'Fog'
            WHEN weather IN ('Clear', 'Cloudy') THEN weather ELSE 'Other' END AS weather,
       latitude, longitude
FROM truck_crashes
WHERE route IN (5, 99)
  AND road_type = 'mainline'
  AND miles_from_road <= 0.25;
