# A second look at my results

After the first version was done, I went back and tested the results that mattered the most. None of the main numbers changed, but I can now explain the gap with Caltrans, and I know which hotspots I can lean on. The queries are in `sql/08_second_look.sql`, and each one is saved as a view in `crashes.db`.

## Why my count was 7% to 8% above Caltrans

The gap comes down to what counts as a highway crash. CHP officers can mark a crash as highway related even when it happened on a street next to the highway, like March Lane or Hammer Lane. The [Caltrans report](https://data.ca.gov/dataset/2024-crash-data-on-state-highway-system) says it leaves out crashes that are "associated with (as opposed to being on) state highways." When I keep only the crashes where the road written down is a state route, the gap is basically gone.

| Year | Marked highway related | Road is a state route | Caltrans total | Gap left |
| --- | --- | --- | --- | --- |
| 2021 | 3,761 | 3,506 | 3,505 | 0.0% |
| 2022 | 3,585 | 3,314 | 3,320 | -0.2% |
| 2023 | 3,596 | 3,370 | 3,347 | 0.7% |
| 2024 | 3,623 | 3,368 | 3,383 | -0.4% |

It is important to note that this matches totals, not individual crashes, because Caltrans does not publish its list. Some streets are also state routes under another name, like Kettleman Lane, which is part of Highway 12. This gap never affected the hotspots, since those only use crashes where the road is Highway 99 or I-5.

## How sure I am about each hotspot

I tested 89 miles at 95%, so about 2 of them could land above the average just by luck. With this in mind, I ran the 9 hotspots through a stricter range (99.9%), and then through traffic volumes that change at every interchange.

| Hotspot mile | Highway | Confidence |
| --- | --- | --- |
| Austin Rd, Manteca | 99 | Strong |
| Hwy 120 west, Manteca | 99 | Strong |
| Hwy 26 / Fremont St, Stockton | 99 | Strong |
| Stewart Rd, Lathrop | I-5 | Strong |
| Hwy 88 / Waterloo Rd, Stockton | 99 | Likely |
| Golden Gate Ave, Stockton | 99 | Likely |
| Fulton Ave, Ripon | 99 | Likely |
| Hwy 120, Lathrop | I-5 | Likely |
| Jack Tone Rd, Ripon | 99 | Borderline |

Strong means it passed both tests, likely means it passed one, and borderline means it passed neither. The four strong ones were also in the top eight in both halves of the data, 2020 to 2022 and 2023 to 2024.

## My mile boundaries were splitting the worst spot

My miles start at whole numbers, so a cluster sitting on a boundary gets cut in two. To check for that, I slid a one-mile window up the road a tenth of a mile at a time. The worst mile on Highway 99 actually runs from mile 4.6 to 5.6, in Manteca, with 78 crashes and a rate of 266. My fixed miles showed it as two separate hotspots at 187 and 164.

The same thing happens on I-5 on a smaller scale. The peak there is mile 13.5 to 14.5 with 102 crashes and a rate of 139, right across the two hotspots I already had.

I kept the fixed miles for the ranking, because every mile gets treated the same and no crash is counted twice. The sliding window is just for finding the peak, and since it searches for the highest number, that number will always look a little extreme.
