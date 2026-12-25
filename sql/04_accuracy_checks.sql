-- ACCURACY CHECK A. My totals against the official published ones.
-- This covers ALL crashes and not only truck crashes, because I couldn't find a published truck total for these two roads.
-- If the full data is close to the official numbers, then the truck crashes are at least coming from a complete source.
DROP VIEW IF EXISTS accuracy_check;
CREATE VIEW accuracy_check AS
WITH ours AS (
    SELECT year, 'State highway crashes' AS measure, SUM(state_highway) AS our_value FROM crashes GROUP BY year
    UNION ALL SELECT year, 'State highway fatal crashes', SUM(state_highway AND killed > 0) FROM crashes GROUP BY year
    UNION ALL SELECT year, 'State highway people killed', SUM(state_highway * killed) FROM crashes GROUP BY year
    UNION ALL SELECT year, 'State highway people injured', SUM(state_highway * injured) FROM crashes GROUP BY year
    UNION ALL SELECT year, 'All roads: people killed or injured', SUM(killed + injured) FROM crashes GROUP BY year
)
SELECT o.measure, o.year, u.our_value, o.official_value, u.our_value - o.official_value AS difference,
       ROUND(100.0 * (u.our_value - o.official_value) / o.official_value, 1) AS percent_difference, o.source
FROM official_totals o JOIN ours u USING (year, measure)
ORDER BY o.measure, o.year;

-- ACCURACY CHECK C. Do the two CHP files agree? This puts deaths on the crash form next to deaths in the injury file.
DROP VIEW IF EXISTS death_check;
CREATE VIEW death_check AS
SELECT c.year, SUM(c.killed) AS deaths_on_crash_form,
       (SELECT COUNT(*) FROM injuries i JOIN crashes x USING (crash_id) WHERE x.year = c.year AND i.injury_level = 'Killed') AS deaths_in_injury_file
FROM crashes c GROUP BY c.year;

-- ACCURACY CHECK B. Where every truck crash ended up. Line 1 minus lines 2 to 5 has to equal line 6.
DROP VIEW IF EXISTS crash_funnel;
CREATE VIEW crash_funnel AS
SELECT 1 AS step, 'Crashes involving trucks that name Highway 99 or I-5' AS what, COUNT(*) AS crashes FROM truck_crashes WHERE route IS NOT NULL
UNION ALL SELECT 2, 'minus: on a ramp or connector', COUNT(*) FROM truck_crashes WHERE road_type = 'ramp'
UNION ALL SELECT 3, 'minus: on a frontage road', COUNT(*) FROM truck_crashes WHERE road_type = 'frontage'
UNION ALL SELECT 4, 'minus: main lanes, but no coordinates', COUNT(*) FROM truck_crashes WHERE road_type = 'mainline' AND mile IS NULL
UNION ALL SELECT 5, 'minus: main lanes, but coordinates are over 1/4 mile off the road', COUNT(*) FROM truck_crashes WHERE road_type = 'mainline' AND miles_from_road > 0.25
UNION ALL SELECT 6, 'equals: crashes mapped to a one-mile segment', COUNT(*) FROM corridor_crashes;
