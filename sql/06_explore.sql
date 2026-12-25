-- PRACTICE QUERIES. I run these one at a time in DB Browser for SQLite, and each one answers a single question.

-- Q1. Which ten miles have the highest rate?
SELECT rate_rank, route, place, crashes, ROUND(rate, 1) AS rate FROM hotspots WHERE rate_rank <= 10 ORDER BY rate_rank;

-- Q2. How do the two highways compare? (Add everything up first, then divide. Averaging the segment rates gives the wrong answer.)
SELECT route, SUM(crashes) AS crashes, SUM(fatal_crashes) AS fatal, ROUND(SUM(crashes) * 1e8 / SUM(truck_miles), 1) AS rate
FROM hotspots GROUP BY route;

-- Q3. Is it getting better or worse?
SELECT c.route, c.year, c.crashes, ROUND(c.crashes * 1e8 / e.truck_miles, 1) AS rate
FROM (SELECT route, year, COUNT(*) AS crashes FROM corridor_crashes GROUP BY route, year) c
JOIN (SELECT route, year, SUM(truck_miles) AS truck_miles FROM segment_exposure GROUP BY route, year) e USING (route, year)
ORDER BY c.route, c.year;

-- Q4. What time of day do they happen?
SELECT hour, COUNT(*) AS crashes FROM corridor_crashes GROUP BY hour ORDER BY hour;

-- Q5. What kinds of crashes are they, and how often does someone get hurt?
SELECT collision_type, COUNT(*) AS crashes, ROUND(100.0 * AVG(severity <> 'Property damage only'), 1) AS percent_injury_or_fatal
FROM corridor_crashes GROUP BY collision_type ORDER BY crashes DESC;

-- Q6. How much of the total is in the hotspot miles, and how much of the road is that?
SELECT ROUND(100.0 * SUM(CASE WHEN is_hotspot THEN crashes ELSE 0 END) / SUM(crashes), 1) AS percent_of_crashes,
       ROUND(100.0 * SUM(CASE WHEN is_hotspot THEN length_miles ELSE 0 END) / SUM(length_miles), 1) AS percent_of_miles
FROM hotspots;

-- Q7. Why did I use EXISTS and not JOIN? Because the JOIN counts some crashes more than once.
SELECT (SELECT COUNT(*) FROM truck_crashes) AS correct,
       (SELECT COUNT(*) FROM crashes c JOIN parties p USING (crash_id) JOIN vehicle_types v USING (vehicle_type_id)
        WHERE v.truck_role <> 'not a truck') AS inflated_by_join;
