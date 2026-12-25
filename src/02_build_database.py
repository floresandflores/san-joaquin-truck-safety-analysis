"""Step 2. Load the raw downloads into one SQLite database.

Python handles the parts SQL is bad at, like reading files, cleaning up text and
finding the closest point on the highway for each crash. It also labels the vehicle
codes and fills in the truck counts between Caltrans count spots. Which crashes
count and how the rates work is all in the sql/ folder.
"""
import json, math, re, sqlite3, sys
from pathlib import Path
import openpyxl

RAW, DB = Path(sys.argv[1]), Path(sys.argv[2])
YEARS = range(2020, 2025)
DB.unlink(missing_ok=True)
con = sqlite3.connect(DB)
load = lambda name: json.loads((RAW / name).read_text())

def table(name, columns, rows):
    cols = [c.split()[0] for c in columns.split(", ")]
    con.execute(f"CREATE TABLE {name} ({columns})")
    con.executemany(f"INSERT INTO {name} ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})", rows)
    print(f"{name:22}{con.execute(f'SELECT COUNT(*) FROM {name}').fetchone()[0]:>8,} rows")

# ---------- 1. The highways, as a point every 0.1 mile (from Caltrans) ----------
points = {5: [], 99: []}
for f in load("postmiles.json"):
    a = f["attributes"]
    points[a["Route"]].append(dict(odo=a["Odometer"], pm=a["PM"], pfx=a["PMPrefix"] or "", side=a["Direction"],
                                   lat=f["geometry"]["y"], lon=f["geometry"]["x"]))
road = []            # (route, mile, postmile label, lat, lon), northbound side, south to north
for route, pts in points.items():
    start = min(p["odo"] for p in pts)
    for p in pts: p["mile"] = p["odo"] - start      # miles north of the county line
    seen = set()
    for p in sorted((p for p in pts if p["side"] == "NB"), key=lambda p: p["mile"]):
        key = round(p["mile"], 2)
        if key in seen: continue
        seen.add(key); road.append((route, round(p["mile"], 3), f'{p["pfx"]}{p["pm"]:.3f}', p["lat"], p["lon"]))
table("road_points", "route INTEGER, mile REAL, postmile TEXT, latitude REAL, longitude REAL", road)
LENGTH = {r: max(x[1] for x in road if x[0] == r) for r in (5, 99)}

def pm_to_mile(route, prefix, pm):
    p = min((p for p in points[route] if p["pfx"] == (prefix or "")), key=lambda p: abs(p["pm"] - pm))
    return p["mile"] + (pm - p["pm"])

# ---------- 2. Crashes ----------
def clean_reason(text):
    """'VC 22350 ' and '22350' are the same law, so I only keep the section number."""
    m = re.search(r"\d{4,5}(?:\.\d+)?", text or "")
    return m.group(0) if m else None

LABEL = r"(?:SR|S/R|SRT|S|I|US|HWY|HIGHWAY|INTERSTATE|INTERTATE|ROUTE|RT|RTE|CA|NB|SB|N/B|S/B)"
ROUTE = re.compile(rf"(?<![\dA-Z]){LABEL}\W{{0,3}}0*(5|99)(?!\d|TH)|^1-(5) [NS]/?B|^0*(5|99) [NS]/?B|\b(99) FRONTAGE")
OTHER_ROAD_FIRST = re.compile(r"^(?:SR|I|HWY|HIGHWAY|INTERSTATE|STATE ROUTE|RT|RTE)\W{0,3}(?!0*(?:5|99)(?!\d))\d+")

SHORT = {"ROAD": "RD", "AVENUE": "AVE", "AV": "AVE", "BOULEVARD": "BLVD", "BL": "BLVD", "LANE": "LN", "STREET": "ST", "DRIVE": "DR", "EIGHT": "8"}
def clean_street(text):
    """'AUSTIN ROAD', 'Austin Rd.' and 'AUSTIN RD' all turn into one name, so they get counted together."""
    text = re.sub(r"\(.*?\)|\b[NSEW]/B\b|\b[UO]/C\b|\.", " ", (text or "").upper())
    return " ".join(SHORT.get(w, w) for w in text.split()) or None

def road_type(text):
    if re.search(r"FRONTAGE|\bFR(?:NTG)?\.? R", text): return "frontage"
    if re.search(r"\bTO\b|\bFROM\b|RAMP|CONNECTOR|\bO[NF]F? ?R", text): return "ramp"
    if OTHER_ROAD_FIRST.search(text): return "ramp"
    return "mainline"

LINES = {}
for route, pts in points.items():
    for side in ("NB", "SB"):
        line = sorted((p for p in pts if p["side"] == side), key=lambda p: p["mile"])
        LINES.setdefault(route, []).extend((p, q) for p, q in zip(line, line[1:]) if 0 < q["mile"] - p["mile"] < 0.15)

def snap(route, lat, lon):
    """Find the closest spot on that highway. Gives back (miles north of the county line, miles off the road)."""
    kx, ky = 69.17 * math.cos(math.radians(lat)), 69.0      # miles per degree around here
    best = (1e9, None)
    for p, q in LINES[route]:
        ax, ay, bx, by = (p["lon"] - lon) * kx, (p["lat"] - lat) * ky, (q["lon"] - lon) * kx, (q["lat"] - lat) * ky
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) or 1)))
        d = math.hypot(ax + t * dx, ay + t * dy)
        if d < best[0]: best = (d, p["mile"] + t * (q["mile"] - p["mile"]))
    return round(best[1], 3), round(best[0], 3)

crashes = []
for y in YEARS:
    for c in load(f"crashes_{y}.json"):
        text = re.sub(r"\s+", " ", (c["PrimaryRoad"] or "").upper()).strip()
        m = ROUTE.search(text)
        route = int(next(g for g in m.groups() if g)) if m else None
        kind = road_type(text) if route else None
        lat, lon = c["Latitude"], c["Longitude"]
        mile = dist = None
        if route and lat and lon: mile, dist = snap(route, lat, lon)
        t = c["Crash Date Time"]
        light = (c["LightingDescription"] or "UNKNOWN").strip("*").capitalize()
        crashes.append((c["Collision Id"], t[:10], int(t[:4]), int(t[5:7]), int(t[11:13]), c["Day Of Week"],
            int(c["NumberKilled"] or 0), int(c["NumberInjured"] or 0), 1 if c["IsHighwayRelated"] == "True" else 0,
            text, clean_street(c["SecondaryRoad"]), route, kind, mile, dist, lat, lon,
            (c["Collision Type Description"] or "UNKNOWN").replace("PEDESTRAIN", "PEDESTRIAN").capitalize(),
            clean_reason(c["Primary Collision Factor Violation"]), light, (c["Weather 1"] or "UNKNOWN").strip().capitalize()))
table("crashes", "crash_id INTEGER PRIMARY KEY, crash_date TEXT, year INTEGER, month INTEGER, hour INTEGER, weekday TEXT, "
      "killed INTEGER, injured INTEGER, state_highway INTEGER, primary_road TEXT, secondary_road TEXT, route INTEGER, "
      "road_type TEXT, mile REAL, miles_from_road REAL, latitude REAL, longitude REAL, collision_type TEXT, "
      "violation_code TEXT, lighting TEXT, weather TEXT", crashes)

# ---------- 3. Parties (one row per driver, parked vehicle, pedestrian...). I don't keep any personal details. ----------
parties, kinds = [], {}
for y in YEARS:
    for p in load(f"parties_{y}.json"):
        parties.append((p["PartyId"], p["CollisionId"], p["PartyNumber"], p["PartyType"], p["Vehicle1TypeId"], p["Vehicle2TypeId"]))
        for n in "12":
            if p[f"Vehicle{n}TypeId"] is not None: kinds[p[f"Vehicle{n}TypeId"]] = p[f"Vehicle{n}TypeDesc"]
table("parties", "party_id INTEGER PRIMARY KEY, crash_id INTEGER, party_number INTEGER, party_type TEXT, "
      "vehicle_type_id INTEGER, towed_type_id INTEGER", parties)
TRUCK = {21, 24, 25, 26, 27, *range(75, 81), *range(85, 91)}      # the truck itself, hazmat versions too
TRAILER = {28, 29, 30, 31, 33, 40, 52, 54}                        # big-rig trailers, which sometimes get listed without the tractor
table("vehicle_types", "vehicle_type_id INTEGER PRIMARY KEY, description TEXT, truck_role TEXT",
      [(int(k), v, "truck" if k in TRUCK else "large trailer" if k in TRAILER else "not a truck") for k, v in sorted(kinds.items())])

# Who got hurt and how badly. CHP changed its form during these years, so "severe" has an old name and a new one.
INJURY = {"Fatal": "Killed", "SevereInactive": "Severe", "SuspectSerious": "Severe", "OtherVisibleInactive": "Minor", "SuspectMinor": "Minor",
          "ComplaintOfPainInactive": "Possible", "PossibleInjury": "Possible"}
table("injuries", "person_id INTEGER PRIMARY KEY, crash_id INTEGER, injury_level TEXT", [
    (p["InjuredWitPassId"], p["CollisionId"], INJURY[p["ExtentOfInjuryCode"]])
    for y in YEARS for p in load(f"injured_{y}.json") if p["ExtentOfInjuryCode"]])

# ---------- 4. Caltrans truck counts ----------
counts = []
for y in YEARS:
    sheet = openpyxl.load_workbook(RAW / f"truck_{y}.xlsx", read_only=True).worksheets[1]
    rows = [r for r in sheet.iter_rows(min_row=2, values_only=True) if r[0]]
    for r in rows:
        route, county = str(r[0]).lstrip("0"), str(r[3]).strip()
        if route not in ("5", "99") or not r[10]: continue
        if county == "SJ": mile = pm_to_mile(int(route), r[4], r[5])
        # The first count on 99 north of Modesto covers traffic up to and past the San Joaquin County line.
        elif county == "STA" and route == "99" and r[4] == "R" and abs(r[5] - 22.558) < .001 and r[7] == "A": mile = -2.1
        else: continue
        counts.append((y, int(route), round(mile, 3), r[8].strip(), r[7], int(r[9]), int(r[10]), int(r[21]) + (1900 if int(r[21]) > 50 else 2000), r[22]))
table("truck_counts", "year INTEGER, route INTEGER, mile REAL, location TEXT, leg TEXT, all_vehicles_per_day INTEGER, "
      "trucks_per_day INTEGER, truck_share_measured_in INTEGER, basis TEXT", counts)

# Every interchange has an all-vehicle count (2024 book). I use those to fill the two gaps that no truck count faces.
detail = {5: {}, 99: {}}
for f in load("traffic_gis.json"):
    a = f["attributes"]; route = a["RTE"].strip().lstrip("0")
    if route in ("5", "99") and a["AHEAD_AADT"].strip() and "SB ON FR" not in a["DESCRIPTION"]:
        m = pm_to_mile(int(route), a["PM_PFX"].strip(), float(a["PM"]))
        detail[int(route)][m] = max(int(a["AHEAD_AADT"]), detail[int(route)].get(m, 0))
def interchange_volume(route, mile):
    return detail[route][max((m for m in detail[route] if m <= mile + 1e-6), default=min(detail[route]))]

# ---------- 5. Trucks per day on every 0.1 mile, using the count on either side ----------
volume = []
for y in YEARS:
    for route in (5, 99):
        posts = {}
        for c in counts:
            if c[0] == y and c[1] == route: posts.setdefault(c[2], {})[c[4]] = (c[6], c[5])
        miles = [x[1] for x in road if x[0] == route]
        for a, b in zip(miles, miles[1:]):
            mid = (a + b) / 2
            south = max((m for m in posts if m <= mid), default=None)
            north = min((m for m in posts if m > mid), default=None)
            facing = []
            if south is not None: facing += [posts[south][k] for k in ("A", "O") if k in posts[south]]
            if north is not None: facing += [posts[north][k] for k in ("B", "O") if k in posts[north]]
            method = "bracketed" if len(facing) == 2 else "one side"
            if not facing:       # no truck count faces this stretch, so use interchange traffic x the average truck share nearby
                near = [v for m in (south, north) for v in posts[m].values()]
                total = interchange_volume(route, mid)
                facing = [(total * sum(t / v for t, v in near) / len(near), total)]; method = "estimated"
            volume.append((y, route, a, round(b - a, 4), sum(f[0] for f in facing) / len(facing), sum(f[1] for f in facing) / len(facing), interchange_volume(route, mid), method))
table("road_volume", "year INTEGER, route INTEGER, mile REAL, length_miles REAL, trucks_per_day REAL, vehicles_per_day REAL, interchange_vehicles_2024 REAL, method TEXT", volume)

# ---------- 6. Place names for the one-mile segments ----------
NAMES = {"STANISLAUS/SAN JOAQUIN COUNTY LINE": "Stanislaus County line", "SAN JOAQUIN/SACRAMENTO COUNTY LINE": "Sacramento County line",
 "RIPON, MAIN STREET": "Main St, Ripon", "MILGEO AVENUE": "Milgeo Ave, Ripon", "JACKTONE ROAD": "Jack Tone Rd, Ripon", "MOFFAT BOULEVARD": "Moffat Blvd, Manteca",
 "SOUTH JCT. RTE. 120": "SR-120 west, Manteca", "MANTECA, NORTH JCT. RTE. 120": "SR-120 east / Yosemite Ave, Manteca", "NORTH MANTECA": "North Manteca",
 "TURNER STATION/FRENCH CAMP ROAD": "French Camp Rd", "LITTLE JOHN CREEK": "Little Johns Creek", "STOCKTON,  MARIPOSA ROAD": "Mariposa Rd, Stockton",
 "JCT. RTE. 4 EAST": "SR-4 east, Stockton", "JCT. RTE. 26 WEST": "SR-26 west, Stockton", "JCT. RTE. 4 WEST": "SR-4 west, Stockton", "JCT. RTE. 26 EAST": "SR-26 / Fremont St, Stockton",
 "JCT. RTE. 88 NORTHEAST": "SR-88 / Waterloo Rd, Stockton", "CHEROKEE ROAD": "Cherokee Rd, Stockton", "WILSON WAY": "Wilson Way, Stockton", "HAMMER LANE": "Hammer Ln, Stockton",
 "MORADA LANE": "Morada Ln", "SOUTH LODI": "South Lodi", "LODI, JCT. RTE. 12 WEST": "SR-12 west / Kettleman Ln, Lodi", "LODI, JCT. RTE. 12 EAST": "SR-12 east / Victor Rd, Lodi",
 "LODI, TURNER ROAD": "Turner Rd, Lodi", "WOODBRIDGE ROAD": "Woodbridge Rd", "ACAMPO ROAD": "Acampo Rd", "JAHANT ROAD": "Jahant Rd",
 "JCT. RTE. 580 WEST": "I-580", "JCT. RTE. 132": "SR-132", "JCT. RTE. 33 SOUTH": "SR-33", "KASSON ROAD": "Kasson Rd", "OLD ROUTE 50; 11TH STREET": "11th St, Tracy",
 "JCT. RTE. 205 WEST": "I-205", "JCT. RTE. 120 EAST": "SR-120, Manteca", "LATHROP ROAD": "Lathrop Rd, Lathrop", "FRENCH CAMP OVERCROSSING": "French Camp overcrossing",
 "MATHEWS ROAD": "Mathews Rd", "FRENCH CAMP TURNPIKE": "French Camp Turnpike", "STOCKTON, EIGHTH STREET": "Eighth St, Stockton", "PERSHING AVENUE": "Pershing Ave, Stockton",
 "STOCKTON, MONTE DIABLO AVENUE": "Monte Diablo Ave, Stockton", "COUNTRY CLUB BOULEVARD": "Country Club Blvd, Stockton", "PLYMOUTH RD/RYDE AVE": "Plymouth Rd, Stockton",
 "STOCKTON, MARCH LANE": "March Ln, Stockton", "BENJAMIN HOLT DRIVE": "Benjamin Holt Dr, Stockton", "STOCKTON, HAMMER LANE": "Hammer Ln, Stockton",
 "ATHERTON/EIGHT MILE ROADS": "Eight Mile Rd", "JCT. RTE. 12": "SR-12", "PELTIER ROAD": "Peltier Rd", "WALNUT GROVE ROAD": "Walnut Grove Rd"}
places = {}
for f in load("traffic_gis.json"):
    a = f["attributes"]; route = a["RTE"].strip().lstrip("0")
    if route not in ("5", "99"): continue
    d = a["DESCRIPTION"].strip()
    name = NAMES.get(d) or ("SR-4, Stockton" if d == "STOCKTON, JCT. RTE. 4" else None)
    if name: places[(int(route), round(min(LENGTH[int(route)], pm_to_mile(int(route), a["PM_PFX"].strip(), float(a["PM"]))), 3))] = name
table("landmarks", "route INTEGER, mile REAL, name TEXT", [(r, m, n) for (r, m), n in sorted(places.items())])

# ---------- 7. Official totals, which I only use for the accuracy checks ----------
official = []
num = lambda v: int(float(str(v).replace(",", "").strip()))
for y in range(2021, 2025):
    row = next(r for r in load(f"shs_county_{y}.json") if r["COUNTY"].strip() == "SJ" and r["RURAL_URBAN"].strip() == "COUNTYWIDE" and r["LANE_TYPE"].strip() == "TOTAL")
    for measure, col in [("State highway crashes", "TOTAL_CRASHES"), ("State highway fatal crashes", "FATAL_CRASHES"),
                         ("State highway people killed", "VICTIM_KILLED"), ("State highway people injured", "VICTIM_INJURED")]:
        official.append((y, measure, num(row[col]), "Caltrans, Crash Data on State Highway System"))
for y, v in {2020: 5132, 2021: 5854, 2022: 6220, 2023: 6095}.items():
    official.append((y, "All roads: people killed or injured", v, "California Office of Traffic Safety, county rankings"))
table("official_totals", "year INTEGER, measure TEXT, official_value INTEGER, source TEXT", official)
con.execute("CREATE INDEX idx_party_crash ON parties(crash_id)")
con.execute("CREATE INDEX idx_injury_crash ON injuries(crash_id)")
con.commit()
