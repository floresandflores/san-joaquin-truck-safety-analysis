-- WHEN THEY HAPPEN, IN WHAT CONDITIONS, AND HOW SERIOUS THEY ARE
-- Each view answers one question about the 1,715 crashes I mapped. Open a view in DB Browser to see the result.
-- It is important to remember that patterns 1 to 4 are counts, not rates, because I don't have truck miles by hour,
-- weekday, month or weather. Most crashes happen in daylight, but that does not mean daylight is more dangerous.
-- Only patterns 5 and 6 have a rate per truck mile.

-- PATTERN 1. Time of day and day of week together. SUM(condition) counts the rows where the condition is true.
DROP VIEW IF EXISTS pattern_time;
CREATE VIEW pattern_time AS
SELECT weekday, SUM(hour BETWEEN 0 AND 5) AS midnight_to_6am, SUM(hour BETWEEN 6 AND 11) AS "6am_to_noon",
       SUM(hour BETWEEN 12 AND 17) AS noon_to_6pm, SUM(hour >= 18) AS "6pm_to_midnight", COUNT(*) AS crashes
FROM corridor_crashes GROUP BY weekday
ORDER BY INSTR('MonTueWedThuFriSatSun', SUBSTR(weekday, 1, 3));

-- PATTERN 2. Weather and lighting. The fatal or severe percentage is WITHIN each group, so it is fair to compare.
DROP VIEW IF EXISTS pattern_conditions;
CREATE VIEW pattern_conditions AS
SELECT 'Lighting' AS factor, lighting AS condition, COUNT(*) AS crashes,
       ROUND(100.0 * COUNT(*) / (SELECT COUNT(*) FROM corridor_crashes), 1) AS percent_of_crashes,
       ROUND(100.0 * AVG(severity IN ('Fatal', 'Severe injury')), 1) AS percent_fatal_or_severe
FROM corridor_crashes GROUP BY lighting
UNION ALL
SELECT 'Weather', weather, COUNT(*), ROUND(100.0 * COUNT(*) / (SELECT COUNT(*) FROM corridor_crashes), 1),
       ROUND(100.0 * AVG(severity IN ('Fatal', 'Severe injury')), 1)
FROM corridor_crashes GROUP BY weather;

-- PATTERN 3. Collision types, with the share that ended in any injury and in a severe or fatal one.
DROP VIEW IF EXISTS pattern_collision_type;
CREATE VIEW pattern_collision_type AS
SELECT collision_type, COUNT(*) AS crashes, ROUND(100.0 * AVG(severity <> 'Property damage only'), 1) AS percent_any_injury,
       SUM(severity IN ('Fatal', 'Severe injury')) AS fatal_or_severe
FROM corridor_crashes GROUP BY collision_type ORDER BY crashes DESC;

-- PATTERN 4. Season. Some months are longer than others, so I compare crashes per 30 days and not the raw totals.
DROP VIEW IF EXISTS pattern_season;
CREATE VIEW pattern_season AS
WITH RECURSIVE calendar(day) AS (
    SELECT '2020-01-01' UNION ALL SELECT DATE(day, '+1 day') FROM calendar WHERE day < '2024-12-31'
),
month_days AS (SELECT CAST(STRFTIME('%m', day) AS INTEGER) AS month, COUNT(*) AS days FROM calendar GROUP BY 1)
SELECT m.month, COUNT(c.crash_id) AS crashes, m.days, ROUND(30.0 * COUNT(c.crash_id) / m.days, 1) AS crashes_per_30_days
FROM month_days m LEFT JOIN corridor_crashes c USING (month) GROUP BY m.month;

-- PATTERN 5. Where the fatal and severe crashes are. A single mile has too few of them, so I use five-mile stretches.
DROP VIEW IF EXISTS pattern_severe_stretches;
CREATE VIEW pattern_severe_stretches AS
SELECT h.route, h.segment / 5 * 5 AS from_mile, h.segment / 5 * 5 + 5 AS to_mile,
       SUM(h.fatal_crashes) AS fatal, SUM(h.severe_crashes) AS severe, SUM(h.fatal_crashes + h.severe_crashes) AS fatal_or_severe,
       ROUND(SUM(h.fatal_crashes + h.severe_crashes) * 100000000.0 / SUM(h.truck_miles), 1) AS rate
FROM hotspots h GROUP BY h.route, h.segment / 5 ORDER BY fatal_or_severe DESC;

-- PATTERN 6. How much truck traffic each highway carries, side by side.
DROP VIEW IF EXISTS highway_exposure;
CREATE VIEW highway_exposure AS
SELECT route, ROUND(SUM(length_miles), 1) AS road_miles,
       ROUND(SUM(truck_miles) / SUM(length_miles) / 1827) AS trucks_per_day,      -- 1,827 days in 2020-2024
       ROUND(SUM(truck_miles) / 1000000, 1) AS million_truck_miles,
       ROUND(SUM(vehicle_miles) / 1000000, 1) AS million_vehicle_miles,
       SUM(crashes) AS crashes, SUM(fatal_crashes + severe_crashes) AS fatal_or_severe,
       ROUND(SUM(crashes) * 100000000.0 / SUM(truck_miles), 1) AS per_100m_truck_miles,
       ROUND(SUM(crashes) * 100000000.0 / SUM(vehicle_miles), 1) AS per_100m_vehicle_miles,
       ROUND(SUM(fatal_crashes + severe_crashes) * 100000000.0 / SUM(truck_miles), 1) AS severe_per_100m_truck_miles
FROM hotspots GROUP BY route;
