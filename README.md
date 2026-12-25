# San Joaquin Truck Safety Analysis

I come from a family of truck drivers, so I wanted to look deeper into the hazards of the job and where the danger zones are, and honestly I was just curious too. Highway 99 and I-5 both run through San Joaquin County and carry a lot of trucks, so I mapped every crash involving a truck that I could place on them from 2020 to 2024. Then I compared each mile by how much truck traffic it actually carries.

**What I found:** just 9 of the 89 miles hold 25% of the crashes involving trucks. The highest rate is on Highway 99 around Austin Road in Manteca, at about three times the average. I also ran the 9 hotspots through stricter tests, where four came out strong, four likely and one borderline.

## Why 2020 to 2024

2024 is the latest year with truck counts from Caltrans, and I need those to work out the rate. CHP already has crashes from 2025 and 2026, but there are no truck counts to match them with yet. I went back five full years from there, since a single year only averages about 4 of these crashes per mile, which is too few to compare one mile to another.

## How to open it

1. Install [GitHub Desktop](https://desktop.github.com), sign in, and clone this repo.
2. Double-click `site/index.html`. The dashboard and 3D map open right in your browser, with nothing else to install. The pages are Overview, Patterns, Severity, 3D map and About. On the map you can click any mile, or search for a street like Arch Rd to jump right to it.
3. If you want to run the SQL, install [DB Browser for SQLite](https://sqlitebrowser.org), open `crashes.db`, go to **Execute SQL**, and paste in a query from `sql/06_explore.sql`. The time, weather, season, severity and exposure results are already saved as views, which come from `sql/07_patterns.sql`.
4. If you want to rebuild the dashboard in Power BI, the steps are in `docs/POWER_BI.md`.

## What's in here

| Folder or file | What it is |
| --- | --- |
| `site/` | The dashboard and 3D map |
| `sql/` | Every decision I made in the analysis, in the order it runs, with comments |
| `crashes.db` | The finished SQLite database |
| `exports/truck_crashes_powerbi.xlsx` | A small cleaned file for Power BI |
| `docs/` | My write-up, extra checks and the Power BI steps |
| `src/`, `run_all.py` | The Python that downloads the data, loads the database and adds the street names for the map |

## Rebuilding it from scratch (optional)

You only need this if you want to start over from the original sources. It takes Python 3.10 or newer and about 300 MB of space.

    pip install openpyxl
    python run_all.py

CHP updates its files often, so some counts may come out slightly different from mine.

## Before you quote a number

It is important to remember that this data shows which crashes involved a truck, not who was at fault. The rates are also estimates, since some of the Caltrans truck percentages go all the way back to 1996 to 2007. I go over both in `docs/WRITEUP.md`, and the stricter tests are in `docs/SECOND_LOOK.md`.

## Sources

The crash data is from CHP (CCRS), and the truck and traffic counts are from Caltrans. The street names on the site come from the Caltrans list of highway bridges. I checked my totals against the Caltrans Crash Data on State Highway System and the California Office of Traffic Safety county rankings. The 3D map uses [three.js](https://threejs.org) (MIT license).
