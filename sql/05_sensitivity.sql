-- WOULD I GET A DIFFERENT ANSWER IF I MADE DIFFERENT CHOICES?
-- Caltrans reuses old truck percentages a lot (1996 for much of I-5), so I rank the segments three other ways to see what holds up.
DROP TABLE IF EXISTS hotspot_robustness;
CREATE TABLE hotspot_robustness AS
WITH strict_trucks AS (            -- 1. only crashes where the main vehicle itself is coded as a truck
    SELECT k.route, k.segment, COUNT(*) AS crashes
    FROM corridor_crashes k
    WHERE EXISTS (SELECT 1 FROM parties p JOIN vehicle_types v USING (vehicle_type_id)
                  WHERE p.crash_id = k.crash_id AND v.truck_role = 'truck' AND p.party_type = 'Driver')
    GROUP BY k.route, k.segment
)
SELECT h.route, h.segment, h.place, h.is_hotspot, h.rate_rank,
       RANK() OVER (ORDER BY COALESCE(s.crashes, 0) / h.truck_miles DESC) AS rank_moving_trucks_only,
       RANK() OVER (ORDER BY h.crashes / h.vehicle_miles DESC)            AS rank_per_vehicle_mile,   -- 2. all traffic, using 2024 counts
       RANK() OVER (ORDER BY (h.injury_crashes + h.fatal_crashes) / h.truck_miles DESC) AS rank_injury_or_fatal,  -- 3. only crashes where someone was hurt or killed
       h.count_rank
FROM hotspots h LEFT JOIN strict_trucks s USING (route, segment)
WHERE h.crashes >= 10;
