# San Joaquin Truck Safety Analysis: rebuilding the dashboard in Power BI

These are my steps for rebuilding the dashboard in Power BI. The Excel file has three tables that connect to each other, which makes it good practice for a real data model.

- **Crashes**: one row per crash (1,715 rows).
- **Segments**: one row per mile of highway (89 rows).
- **Exposure**: truck miles for each mile and year (445 rows).

Some spots have a different name here than on my dashboard, because this file uses the older Caltrans names. For example, Milgeo Ave here is Fulton Ave on the dashboard. The mile numbers are the same in both, and the full list is in `docs/WRITEUP.md`.

## 1. Load the file

Go to **Get data > Excel workbook** and pick `exports/truck_crashes_powerbi.xlsx`. Tick the three tables with the blue headers (Crashes, Segments, Exposure), then hit **Load**.

## 2. Add a year table

Go to **Modeling > New table** and paste this:

    Years = DISTINCT(Exposure[year])

Year shows up in both Crashes and Exposure, and one slicer has to filter both of them. If it only filters one, the rate comes out wrong.

## 3. Connect the tables

In **Model view**, drag to make these four links. Each one should show a 1 on the first side and a * on the second.

- Segments[segment_key] to Crashes[segment_key]
- Segments[segment_key] to Exposure[segment_key]
- Years[year] to Crashes[year]
- Years[year] to Exposure[year]

Power BI sometimes makes its own links, so delete any others you see.

## 4. Add three measures

Go to **Modeling > New measure** and add these one at a time:

    Crash Count = COUNTROWS(Crashes)

    Truck Miles = SUM(Exposure[truck_miles])

    Crash Rate = DIVIDE([Crash Count], [Truck Miles]) * 100000000

A measure is essentially a formula that gets worked out again for whatever is selected, which is why the rate stays right when you filter. Never average the `five_year_rate` column, because that treats a quiet mile the same as a busy one.

## 5. Check the numbers

With no filters on, the cards should show **Crash Count = 1,715** and **Crash Rate = 63.0**. If they don't, go back to the links in step 3.

## 6. Build the page

- Slicers: Segments[highway], Years[year], Crashes[severity]
- Bar chart: Segments[label] by Crash Rate, with a filter of Crash Count at least 10
- Column chart: Years[year] by Crash Count, with Segments[highway] as the legend
- Matrix: Crashes[weekday] on rows, Crashes[hour] on columns, Crash Count as values, with background color turned on
- Column chart: Crashes[month] by Crash Count
- Bar charts: Crashes[lighting], Crashes[weather] and Crashes[collision_type] by Crash Count
- Map: Crashes[latitude] and Crashes[longitude], set to **Don't summarize**

Always use the highway from **Segments** and not the one from Crashes, so it filters both tables.

The weekdays sort alphabetically at first. To fix that, go to **Table view**, add a column `Day Number = WEEKDAY(Crashes[crash_date], 2)`, select the weekday column, then pick **Sort by column > Day Number**.

For the fatal and severe crashes, add this measure and use it in the same charts. It should show 69 with no filters.

    Severe Crashes = CALCULATE([Crash Count], Crashes[severity] IN {"Fatal", "Severe injury"})
