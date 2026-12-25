-- A SECOND LOOK: do the main results hold up when I push on them?
-- This file only adds views. It does not change any number from the earlier steps.

-- CHECK 1. Why do I count 7% to 8% more state highway crashes than Caltrans?
-- Officers can mark a crash as "highway related" even when it happened on a street next to the highway.
-- Caltrans says its report leaves those out, so here I split my count by whether the road name is a state route.
DROP VIEW IF EXISTS caltrans_gap;
CREATE VIEW caltrans_gap AS
WITH state_routes(number) AS (VALUES (4), (5), (12), (26), (33), (88), (99), (120), (132), (205), (580)),
prefixes(prefix) AS (VALUES ('I'), ('SR'), ('S R'), ('RT'), ('RTE'), ('US'), ('HWY'), ('HIGHWAY'), ('ROUTE'), ('INTERSTATE'),
                            ('N B'), ('S B'), ('E B'), ('W B'), ('NB'), ('SB'), ('EB'), ('WB')),
flagged AS (   -- "I-5 N/B" becomes " I 5 N B " so that every spelling can be matched the same way
    SELECT crash_id, year, ' ' || REPLACE(REPLACE(UPPER(primary_road), '-', ' '), '/', ' ') || ' ' AS road
    FROM crashes WHERE state_highway = 1
),
named AS (
    SELECT f.year, EXISTS (SELECT 1 FROM state_routes, prefixes
                           WHERE f.road LIKE '% ' || prefix || ' ' || number || ' %') AS names_a_route
    FROM flagged f
)
SELECT n.year, COUNT(*) AS marked_highway_related, SUM(names_a_route) AS road_is_a_state_route,
       SUM(NOT names_a_route) AS road_is_a_street_name, o.official_value AS caltrans_total,
       ROUND(100.0 * COUNT(*) / o.official_value - 100, 1)           AS percent_gap_all,
       ROUND(100.0 * SUM(names_a_route) / o.official_value - 100, 1) AS percent_gap_state_routes_only
FROM named n JOIN official_totals o ON o.year = n.year AND o.measure = 'State highway crashes'
GROUP BY n.year;

-- CHECK 2. How sure am I about each of the 9 hotspots?
-- When 89 miles are tested at 95%, about 2 can land above the average by luck alone.
-- So I test each one again with a much stricter range (99.9%, which is 3.29 instead of 1.96),
-- and again using traffic volumes that change at every interchange instead of the average between truck count posts.
DROP VIEW IF EXISTS hotspot_confidence;
CREATE VIEW hotspot_confidence AS
WITH finer AS (    -- same truck percentage, but applied to the interchange volumes
    SELECT route, CAST(mile + 0.0001 AS INTEGER) AS segment,
           SUM(interchange_vehicles_2024 * trucks_per_day / vehicles_per_day * length_miles
               * CASE WHEN year % 4 = 0 THEN 366 ELSE 365 END) AS truck_miles
    FROM road_volume GROUP BY 1, 2
),
finer_average AS (SELECT (SELECT COUNT(*) FROM corridor_crashes) * 100000000.0 / SUM(truck_miles) AS rate FROM finer),
halves AS (        -- does the same mile show up in both halves of the data?
    SELECT e.route, e.segment, e.year >= 2023 AS late, SUM(e.truck_miles) AS truck_miles,
           (SELECT COUNT(*) FROM corridor_crashes k WHERE k.route = e.route AND k.segment = e.segment
            AND (k.year >= 2023) = (e.year >= 2023)) AS crashes
    FROM segment_exposure e GROUP BY e.route, e.segment, late
),
half_ranks AS (SELECT *, RANK() OVER (PARTITION BY late ORDER BY crashes / truck_miles DESC) AS place_in_half FROM halves),
tests AS (
    SELECT h.route, h.segment, h.place, h.crashes, ROUND(h.rate) AS rate,
           h.crashes * POWER(1 - 1.0/(9*h.crashes) - 3.29/(3*SQRT(h.crashes)), 3) * 100000000.0 / h.truck_miles
             > h.average_rate AS passes_strict_range,
           h.crashes * POWER(1 - 1.0/(9*h.crashes) - 1.96/(3*SQRT(h.crashes)), 3) * 100000000.0 / f.truck_miles
             > (SELECT rate FROM finer_average) AS passes_finer_volumes,
           a.place_in_half AS rank_2020_to_2022, b.place_in_half AS rank_2023_to_2024
    FROM hotspots h JOIN finer f USING (route, segment)
    JOIN half_ranks a ON a.route = h.route AND a.segment = h.segment AND a.late = 0
    JOIN half_ranks b ON b.route = h.route AND b.segment = h.segment AND b.late = 1
    WHERE h.is_hotspot
)
SELECT *, CASE WHEN passes_strict_range AND passes_finer_volumes THEN 'strong'
               WHEN passes_strict_range OR passes_finer_volumes THEN 'likely' ELSE 'borderline' END AS confidence
FROM tests ORDER BY rate DESC;

-- CHECK 3. Did my mile boundaries split a cluster in two?
-- My miles start at 4.0, 5.0 and so on. Here a one-mile window slides along the road a tenth of a mile at a time.
-- Neighboring windows share crashes, so I use this to find the peak and never add the rows together.
DROP VIEW IF EXISTS sliding_mile;
CREATE VIEW sliding_mile AS
WITH tenths AS (   -- crashes and truck miles for each tenth of a mile
    SELECT route, CAST(ROUND(mile * 10 - 0.25) AS INTEGER) AS tenth, SUM(length_miles) / 5 AS miles,
           SUM(trucks_per_day * length_miles * CASE WHEN year % 4 = 0 THEN 366 ELSE 365 END) AS truck_miles
    FROM road_volume GROUP BY 1, 2
),
crash_tenths AS (SELECT route, CAST(mile * 10 + 0.0001 AS INTEGER) AS tenth, COUNT(*) AS crashes FROM corridor_crashes GROUP BY 1, 2),
windows AS (
    SELECT t.route, t.tenth, SUM(t.miles) OVER w AS miles, SUM(t.truck_miles) OVER w AS truck_miles,
           SUM(COALESCE(c.crashes, 0)) OVER w AS crashes
    FROM tenths t LEFT JOIN crash_tenths c USING (route, tenth)
    WINDOW w AS (PARTITION BY t.route ORDER BY t.tenth RANGE BETWEEN CURRENT ROW AND 9 FOLLOWING)
)
SELECT route, tenth / 10.0 AS from_mile, tenth / 10.0 + 1 AS to_mile, crashes, ROUND(crashes * 100000000.0 / truck_miles) AS rate
FROM windows WHERE miles > 0.95 AND crashes >= 10
ORDER BY crashes * 1.0 / truck_miles DESC;
