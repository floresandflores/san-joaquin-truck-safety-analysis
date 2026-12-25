# San Joaquin Truck Safety Analysis: write-up

December 25, 2026

Highway 99 and I-5 both carry a large amount of truck traffic through San Joaquin County, but the crashes involving those trucks are not spread out evenly. From 2020 to 2024, just 9 of the 89 miles hold 25% of them. The highest rate is on Highway 99 around Austin Road in Manteca, at about three times the average for both highways.

## What I found

I mapped 1,715 crashes involving trucks on the main lanes. Of those, 25 had a death, 44 had a severe injury, 431 had other injuries only, and 1,215 had property damage only.

Side swipes are the most common type with 945 crashes, but rear-end crashes lead to an injury or death about twice as often (43% against 22%).

The busiest stretch for these crashes is I-5 between I-205 and Highway 120. Two miles there saw 159 crashes, the most in the county. At first glance it may seem like the worst spot, but about 40,000 trucks a day use part of it, and that is exactly why I looked at the rate and not only the count.

| Hotspot mile | Highway | Crashes | Rate per 100 million truck miles | Likely range |
| --- | --- | --- | --- | --- |
| Austin Rd, Manteca | 99 | 55 | 187 | 141 to 244 |
| Hwy 120 west, Manteca | 99 | 48 | 164 | 121 to 217 |
| Hwy 26 / Fremont St, Stockton | 99 | 41 | 135 | 97 to 184 |
| Stewart Rd, Lathrop | I-5 | 93 | 127 | 102 to 155 |
| Hwy 88 / Waterloo Rd, Stockton | 99 | 32 | 117 | 80 to 166 |
| Golden Gate Ave, Stockton | 99 | 27 | 117 | 77 to 170 |
| Fulton Ave, Ripon | 99 | 36 | 109 | 76 to 151 |
| Jack Tone Rd, Ripon | 99 | 30 | 102 | 69 to 146 |
| Hwy 120, Lathrop | I-5 | 66 | 96 | 74 to 122 |

The average for both highways is 63. On the dashboard I show this as "3.0×" the average instead of 187, since that is a lot easier to picture.

These are the names on the dashboard. The SQL and the Power BI file still use the older Caltrans names, so Hwy 120 west shows up there as Moffat Blvd / SR-120 west, Hwy 88 / Waterloo Rd as Waterloo Rd / Cherokee Rd, Golden Gate Ave as SR-4 east / SR-26 west, Fulton Ave as Milgeo Ave, and Hwy 120 in Lathrop as SR-120, Manteca. They are the same miles with the same numbers.

It is key to remember that this shows where crashes involving trucks happen, not who was at fault.

## When they happen and how serious they are

**Time and day.** 86% of the crashes happened Monday to Friday. The busiest hour starts at 1 PM (119 crashes), and Wednesday is the busiest day (324).

**Light.** This stands out to me the most. Only 30% of the crashes happened in the dark, but they make up 57% of the fatal and severe ones. About 7.6% of crashes in the dark were fatal or severe, against 2.5% in daylight.

**Weather.** 85% happened in clear weather and 3.5% in rain. This does not mean rain is safer, it is just clear here most of the time.

**Collision types.** Rear-end crashes are 31% of the total, but 54% of the fatal and severe ones (37 of 69).

**Season.** September to November is the highest, at about 33 crashes per 30 days, and May is the lowest at 22. That difference is a little more than luck alone would usually give.

**Fatal and severe crashes.** These are more spread out than crashes overall. The largest group is on I-5 from mile 15 to 25, from Lathrop into south Stockton, with 16 of the 69.

| 2020 to 2024 | Highway 99 | I-5 |
| --- | --- | --- |
| Trucks per day, average | 13,741 | 19,251 |
| Truck miles driven | 974 million | 1.75 billion |
| Share of truck miles | 36% | 64% |
| Share of crashes involving trucks | 41% | 59% |
| Share of fatal or severe crashes | 36% | 64% |
| Crashes per 100 million truck miles | 72.8 | 57.5 |
| Fatal or severe crashes per 100 million truck miles | 2.6 | 2.5 |

Once truck traffic is taken into account, the two highways have nearly the same rate of fatal and severe crashes.

## How I built it, step by step

1. **Got the data.** The crash and party records come from the California Highway Patrol (CCRS), and the truck counts come from Caltrans, one file per year. I kept only San Joaquin County, which is 56,288 crashes and 107,524 parties. A "party" is essentially anyone or anything in the crash, like a driver, a parked car or a pedestrian.

   I used 2020 to 2024 because 2024 is the latest year with Caltrans truck counts, and the rate needs both the crashes and the truck counts. CHP has crashes from 2025 and 2026 already, but there are no truck counts to match them with yet. Going back five full years also gives each mile more to work with, since a single year only averages about 4 of these crashes per mile. The CHP files go back to 2016, so older years could be added later.
2. **Loaded it into SQLite.** Python reads the files, cleans up the text and finds the closest point on the highway for each crash. The decisions about what to count are in the SQL.
3. **Defined a truck.** Two-axle trucks, three-axle trucks, tank trucks and truck tractors count, while pickups and vans do not. The Caltrans truck counts leave out four-tire pickups and vans too, so both halves of the rate describe the same vehicles.
4. **Found the crashes involving trucks.** One crash can have several parties, so I used EXISTS to ask whether at least one of them was a truck. A plain JOIN counts 5,199 across the county when the correct number is 4,814.
5. **Kept the main lanes only.** I left out 181 ramp crashes and 28 frontage road crashes, since the truck counts only describe the main lanes. Another 57 had missing or wrong coordinates.
6. **Cut the roads into miles.** Segment 4 on Highway 99 means mile 4 to mile 5 north of the Stanislaus County line.
7. **Worked out truck miles.** This is trucks per day × days in the year × length of road, added up over the five years.
8. **Calculated the rate.** Crashes ÷ truck miles × 100 million.
9. **Flagged the hotspots.** A mile needs at least 10 crashes, and the bottom of its 95% range still has to be above the average.
10. **Checked it.** I compared my totals with the official ones, then ranked the miles in other ways to see if the answer held up.
11. **Named the spots.** Nearly every street that crosses these highways does it on a bridge, so I used the Caltrans bridge list to name each mile by the street people would actually know.

## How accurate it is

| Check | Result |
| --- | --- |
| People killed or injured, whole county, 2020 to 2023, against the Office of Traffic Safety | Within 1.5% every year |
| State highway crashes, 2021 to 2024, against Caltrans | 7% to 8% higher every year |
| State highway fatal crashes, 2021 to 2024, against Caltrans | 1 to 7 more each year |
| Every crash involving a truck that names Highway 99 or I-5 | All 1,981 accounted for |

The Caltrans gap comes down to what counts as a highway crash. CHP officers can mark a crash as highway related even when it happened on a street next to the highway, and the Caltrans report says it leaves those out. When I count only the crashes where the road is a state route, my totals are within 1% of theirs every year from 2021 to 2024. It is key to note that this matches the totals and not each individual crash. The full check is in `docs/SECOND_LOOK.md`.

These checks cover all crashes and not only the ones with trucks, because I could not find a published truck total for these two highways.

## What I would be careful about

**Some truck counts are old.** Caltrans reuses its truck percentages for years. The I-5 percentage from I-205 to north Stockton dates from 1996, and most of Highway 99 dates from 2003 or 2004.

**Highway 99 against I-5.** Highway 99 has the higher rate per truck mile (73 against 57). On the flip side, I-5 is higher per mile driven by all vehicles. With this in mind, I would not claim that either road is more dangerous.

**The top spots are more solid.** Four miles stay in the top eight under every ranking I tried: the Austin Road and Highway 120 west miles in Manteca, Fremont Street in Stockton, and Stewart Road on I-5. When I ran stricter tests, those same four came out strong, four more came out likely, and Jack Tone Road was borderline. That is also in `docs/SECOND_LOOK.md`.

**My mile lines split the worst spot.** The top two miles on Highway 99 sit right next to each other in Manteca. When I slide the one-mile window to where the crashes bunch up the most, mile 4.6 to 5.6 has 78 crashes, at about four times the average. I kept the fixed miles for the ranking so that no crash gets counted twice.

**Some stretches are estimated.** About 3.7 miles of I-5 have no truck count facing them, so I estimated those from the total traffic and the truck percentages nearby.

## Sources

- [CHP crash data (CCRS)](https://data.ca.gov/dataset/ccrs)
- [Caltrans traffic and truck counts](https://dot.ca.gov/programs/traffic-operations/census)
- [Caltrans crash data on state highways, 2024](https://data.ca.gov/dataset/2024-crash-data-on-state-highway-system)
- [Office of Traffic Safety, San Joaquin County 2022](https://www.ots.ca.gov/rankings/san-joaquin-county-2022/)
