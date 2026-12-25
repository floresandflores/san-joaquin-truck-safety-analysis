-- STEP 5. Get the crashes, rate and rank for every one-mile segment, 2020-2024.
-- LEFT JOIN keeps a segment even if it had zero crashes. An inner JOIN would drop those miles without telling me.
-- I add up crashes and exposure separately and join them after, so nothing gets counted twice.
DROP TABLE IF EXISTS hotspots;
CREATE TABLE hotspots AS
WITH crash_totals AS (
    SELECT route, segment,
           COUNT(*)                                AS crashes,
           SUM(severity = 'Fatal')                 AS fatal_crashes,
           SUM(severity = 'Severe injury')         AS severe_crashes,
           SUM(severity IN ('Severe injury', 'Other injury')) AS injury_crashes,
           SUM(severity = 'Property damage only')  AS damage_only_crashes,
           SUM(killed) AS people_killed, SUM(injured) AS people_injured
    FROM corridor_crashes GROUP BY route, segment
),
exposure AS (
    SELECT route, segment, SUM(truck_miles) AS truck_miles, SUM(vehicle_miles) AS vehicle_miles,
           AVG(trucks_per_day) AS trucks_per_day
    FROM segment_exposure GROUP BY route, segment
),
rates AS (
    SELECT s.route, s.segment, s.place, s.top_cross_street, s.start_postmile, s.length_miles,
           COALESCE(c.crashes, 0) AS crashes, COALESCE(c.fatal_crashes, 0) AS fatal_crashes,
           COALESCE(c.severe_crashes, 0) AS severe_crashes,
           COALESCE(c.injury_crashes, 0) AS injury_crashes, COALESCE(c.damage_only_crashes, 0) AS damage_only_crashes,
           COALESCE(c.people_killed, 0) AS people_killed, COALESCE(c.people_injured, 0) AS people_injured,
           e.trucks_per_day, e.truck_miles, e.vehicle_miles,
           -- rate = crashes per 100 million truck miles, which is the usual unit in road safety
           COALESCE(c.crashes, 0) * 100000000.0 / e.truck_miles AS rate
    FROM segments s
    JOIN exposure e USING (route, segment)
    LEFT JOIN crash_totals c USING (route, segment)
),
ranges AS (
    -- Small counts bounce around by luck, so this gives each rate a 95% range (Byar's method for counts).
    SELECT *,
           CASE WHEN crashes = 0 THEN 0 ELSE
             crashes * POWER(1 - 1.0/(9*crashes) - 1.96/(3*SQRT(crashes)), 3) END * 100000000.0 / truck_miles AS rate_low,
           (crashes+1) * POWER(1 - 1.0/(9*(crashes+1)) + 1.96/(3*SQRT(crashes+1)), 3) * 100000000.0 / truck_miles AS rate_high,
           (SELECT SUM(crashes) * 100000000.0 / SUM(truck_miles) FROM rates) AS average_rate
    FROM rates
)
SELECT *,
       RANK() OVER (ORDER BY crashes DESC) AS count_rank,
       -- I only rank segments with 10+ crashes, so a quiet mile with two crashes can't end up on top.
       CASE WHEN crashes >= 10 THEN RANK() OVER (PARTITION BY crashes >= 10 ORDER BY rate DESC) END AS rate_rank,
       -- To be a hotspot, even the LOW end of the range has to be above the average for both highways.
       (crashes >= 10 AND rate_low > average_rate) AS is_hotspot
FROM ranges;
