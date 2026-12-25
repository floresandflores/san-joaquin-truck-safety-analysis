-- STEP 3. Cut each highway into one-mile segments, starting at the Stanislaus County line and going north.
-- CAST just chops off the decimal, so 3.7 becomes 3 and everything from mile 3.0 to 3.99 lands in segment 3.
-- Anything at the very end of the road stays in the last segment.
DROP TABLE IF EXISTS segments;
CREATE TABLE segments AS
WITH pieces AS (
    SELECT route, CAST(mile + 0.0001 AS INTEGER) AS segment, mile, length_miles
    FROM road_volume WHERE year = 2024
),
bounds AS (
    SELECT route, segment, MIN(mile) AS start_mile, SUM(length_miles) AS length_miles
    FROM pieces GROUP BY route, segment
)
SELECT b.*,
       -- Use the landmarks inside the segment. If there are none, use the ones on either side.
       COALESCE(
         (SELECT GROUP_CONCAT(name, ' / ') FROM (SELECT DISTINCT l.name FROM landmarks l
            WHERE l.route = b.route AND l.mile >= b.start_mile AND l.mile < b.start_mile + b.length_miles + 0.02)),
         (SELECT l.name FROM landmarks l WHERE l.route = b.route AND l.mile < b.start_mile ORDER BY l.mile DESC LIMIT 1)
         || ' to ' ||
         (SELECT l.name FROM landmarks l WHERE l.route = b.route AND l.mile > b.start_mile ORDER BY l.mile LIMIT 1)
       ) AS place,
       (SELECT r.postmile FROM road_points r
        WHERE r.route = b.route ORDER BY ABS(r.mile - b.start_mile) LIMIT 1) AS start_postmile,
       -- The cross street that officers wrote down the most.
       (SELECT c.secondary_road FROM corridor_crashes k JOIN crashes c USING (crash_id)
        WHERE k.route = b.route AND k.segment = b.segment AND c.secondary_road IS NOT NULL
        GROUP BY c.secondary_road ORDER BY COUNT(*) DESC, c.secondary_road LIMIT 1) AS top_cross_street
FROM bounds b;

-- STEP 4. Exposure, which is essentially how many miles trucks drove on each segment each year.
-- truck miles = trucks per day x days in the year x length of road
-- Without this there is no fair way to compare a quiet road to a busy one.
DROP TABLE IF EXISTS segment_exposure;
CREATE TABLE segment_exposure AS
SELECT v.year, v.route, CAST(v.mile + 0.0001 AS INTEGER) AS segment,
       SUM(v.trucks_per_day * v.length_miles) / SUM(v.length_miles) AS trucks_per_day,
       SUM(v.trucks_per_day * v.length_miles) * CASE WHEN v.year % 4 = 0 THEN 366 ELSE 365 END AS truck_miles,
       SUM(v.interchange_vehicles_2024 * v.length_miles) * CASE WHEN v.year % 4 = 0 THEN 366 ELSE 365 END AS vehicle_miles
FROM road_volume v
GROUP BY v.year, v.route, CAST(v.mile + 0.0001 AS INTEGER);
