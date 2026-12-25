"""Step 5. Name every mile by the streets people actually know, so you don't need postmiles or exit numbers.

Caltrans has a list of every bridge on its highways, and nearly every street that crosses Highway 99 or I-5
does it on a bridge. So I use that list to get the cross streets and exactly where they are.
This only reads crashes.db, so no crash or rate changes here. It writes site/places.js."""
import json, re, sqlite3, sys, urllib.parse, urllib.request
from pathlib import Path
DB, RAW, SITE = map(Path, sys.argv[1:4]); RAW.mkdir(exist_ok=True)
con = sqlite3.connect(DB)

# ---------- 1. Download from Caltrans (only once, after that it uses the copy in raw/) ----------
def layer(name, service, where, fields, **extra):
    file = RAW / name
    if not file.exists():
        q = urllib.parse.urlencode({"where": where, "outFields": fields, "outSR": 4326, "f": "json", **extra})
        data = json.load(urllib.request.urlopen(f"https://gisdata.dot.ca.gov/arcgis/rest/services/{service}/MapServer/0/query?{q}", timeout=100))
        assert data.get("features") and not data.get("exceededTransferLimit"), (name, "download incomplete")
        file.write_text(json.dumps(data))
    return json.loads(file.read_text())["features"]
bridges = layer("bridges.json", "CHhighway/State_Highway_Bridges", "CO LIKE 'SJ%'", "RTE,PM,NAME")
streets = layer("streets.json", "CHhighway/CRS_Functional_Classification", "County_label='SAN JOAQUIN' AND F_System IN (3,4,5)", "F_System",
                geometryPrecision=5, maxAllowableOffset=0.0003)
urban = layer("urban.json", "CHboundary/Adjusted_Urban_Area", " OR ".join(f"NAME LIKE '%{t}%'" for t in ("Stockton", "Lodi", "Manteca", "Tracy", "Ripon")), "NAME",
              geometryPrecision=5, maxAllowableOffset=0.0006)

# ---------- 2. Turn bridge names into everyday names ----------
# Left: how the Caltrans name starts. Right: what to call it, and what kind of thing it is.
NAMES = {99: {"STANISLAUS RIVER": ("Stanislaus River", "river"), "MAIN STREET OC": ("Main St", "street"), "FULTON AVENUE": ("Fulton Ave", "street"),
    "JACK TONE ROAD OC": ("Jack Tone Rd", "street"), "AUSTIN ROAD": ("Austin Rd", "street"), "STATE ROUTE 99 / STATE ROUTE 120": ("Hwy 120 east / Yosemite Ave", "highway"),
    "COTTAGE AVENUE": ("Cottage Ave", "street"), "LOUISE AVENUE": ("Louise Ave", "street"), "LATHROP ROAD": ("Lathrop Rd", "street"),
    "TURNER STATION": ("French Camp Rd", "street"), "LITTLE JOHN CREEK": ("Little Johns Creek", "river"), "ARCH ROAD": ("Arch Rd", "street"),
    "MARIPOSA ROAD": ("Mariposa Rd", "street"), "GOLDEN GATE AVE": ("Golden Gate Ave", "street"), "DR MARTIN LUTHER": ("Martin Luther King Jr Blvd", "street"),
    "N99-W4 CONNECTOR": ("Hwy 4 / Crosstown Freeway", "highway"), "MYRTLE STREET": ("Myrtle St", "street"), "STOCKTON DIVERTING": ("Diverting Canal", "river"),
    "CHEROKEE ROAD": ("Cherokee Rd", "street"), "WILSON WAY": ("Wilson Way", "street"), "CALAVERAS RIVER": ("Calaveras River", "river"), "HAMMER LANE": ("Hammer Ln", "street"),
    "MORADA LANE": ("Morada Ln", "street"), "EIGHT MILE ROAD": ("Eight Mile Rd", "street"), "ARMSTRONG ROAD": ("Armstrong Rd", "street"), "HARNEY LANE": ("Harney Ln", "street"),
    "ROUTE 99/12": ("Hwy 12 west / Kettleman Ln", "highway"), "LODI AVENUE": ("Lodi Ave", "street"), "EAST PINE STREET": ("Pine St", "street"),
    "EAST LOCKEFORD": ("Lockeford St", "street"), "TURNER ROAD": ("Turner Rd", "street"), "MOKELUMNE RIVER": ("Mokelumne River", "river"),
    "WOODBRIDGE ROAD": ("Woodbridge Rd", "street"), "ACAMPO ROAD": ("Acampo Rd", "street"), "PELTIER ROAD": ("Peltier Rd", "street"), "JAHANT ROAD": ("Jahant Rd", "street"),
    "COLLIER ROAD": ("Collier Rd", "street"), "LIBERTY ROAD": ("Liberty Rd", "street"), "SOUTH CHANNEL DRY CREEK": ("Dry Creek", "river")},
  5: {"SB I-5/ I-580": ("I-580", "highway"), "HOSPITAL CREEK": ("Hospital Creek", "river"), "CALIFORNIA AQUEDUCT": ("California Aqueduct", "river"), "BLEWETT ROAD": ("Blewett Rd", "street"),
    "ROUTE 5 N/132": ("Hwy 132", "highway"), "DURHAM FERRY": ("Durham Ferry Rd", "street"), "ROUTE 5 N /33": ("Hwy 33", "highway"), "LINNE ROAD": ("Linne Rd", "street"),
    "KASSON ROAD": ("Kasson Rd", "street"), "11 STREET": ("11th St", "street"), "PARADISE CUT UC": ("Stewart Rd", "street"), "PARADISE CUT": ("Paradise Cut", "river")      # officers call the second one the Stewart Rd undercrossing
   , "SAN JOAQUIN RIVER": ("San Joaquin River", "river"),
    "ROUTE 5/120": ("Hwy 120", "highway"), "LOUISE AVENUE": ("Louise Ave", "street"), "LATHROP ROAD": ("Lathrop Rd", "street"), "ROTH ROAD": ("Roth Rd", "street"),
    "SOUTH EL DORADO": ("El Dorado St", "street"), "MATHEWS ROAD": ("Mathews Rd", "street"), "HOSPITAL ROAD": ("Hospital Rd", "street"), "FRENCH CAMP TURNPIKE": ("French Camp Rd", "street"),
    "DOWNING AVENUE": ("Downing Ave", "street"), "EIGHTH STREET": ("Eighth St", "street"), "ROUTE 5/4 SEPARATION (CHARTER": ("Hwy 4 / Charter Way", "highway"),
    "ROUTE 5/4 SEPARATION": ("Hwy 4 / Crosstown Freeway", "highway"), "STOCKTON CHANNEL": ("Stockton Deep Water Channel", "river"), "MONTE DIABLO": ("Monte Diablo Ave", "street"),
    "SMITH CANAL": ("Smith Canal", "river"), "COUNTRY CLUB": ("Country Club Blvd", "street"), "ALPINE AVENUE": ("Alpine Ave", "street"), "CALAVERAS RIVER": ("Calaveras River", "river"),
    "MARCH LANE": ("March Ln", "street"), "SWAIN ROAD": ("Swain Rd", "street"), "BENJAMIN HOLT": ("Benjamin Holt Dr", "street"), "HAMMER LANE": ("Hammer Ln", "street"),
    "BEAR CREEK": ("Bear Creek", "river"), "MCAULIFFE": ("McAuliffe Rd", "street"), "EIGHT MILE ROAD": ("Eight Mile Rd", "street"), "THORNTON ROAD": ("Thornton Rd", "street"),
    "ROUTE 5 / 12": ("Hwy 12", "highway"), "TURNER ROAD": ("Turner Rd", "street"), "WOODBRIDGE ROAD": ("Woodbridge Rd", "street"), "PELTIER ROAD": ("Peltier Rd", "street"),
    "WALNUT GROVE": ("Walnut Grove Rd", "street"), "BARBER ROAD": ("Barber Rd", "street"), "MOKELUMNE RIVER": ("Mokelumne River", "river")}}
# These connect to the highway without their own bridge, so I get their positions from the Caltrans traffic count list.
JUNCTIONS = {(99, "SR-120 west, Manteca"): "Hwy 120 west", (99, "SR-4 east, Stockton"): "Hwy 4 east / Farmington Rd", (99, "SR-26 / Fremont St, Stockton"): "Hwy 26 / Fremont St",
    (99, "SR-88 / Waterloo Rd, Stockton"): "Hwy 88 / Waterloo Rd", (99, "SR-12 east / Victor Rd, Lodi"): "Hwy 12 east / Victor Rd", (5, "I-205"): "I-205", (5, "Pershing Ave, Stockton"): "Pershing Ave"}

points = {r: con.execute("SELECT mile, postmile, latitude, longitude FROM road_points WHERE route = ? ORDER BY mile", (r,)).fetchall() for r in (5, 99)}
def to_mile(route, text):
    """'R14.46' is a postmile. Find the highway point with the closest postmile and the same letter in front."""
    letter, number = re.match(r"([A-Z]?)([\d.]+)", text).groups()
    near = min((p for p in points[route] if re.match("[A-Z]?", p[1]).group() == letter), key=lambda p: abs(float(re.sub("[A-Z]", "", p[1])) - float(number)))
    return near[0] + float(number) - float(re.sub("[A-Z]", "", near[1]))
def spot(route, mile): return min(points[route], key=lambda p: abs(p[0] - mile))[2:]

crossings = {5: {}, 99: {}}
for f in bridges:
    a = f["attributes"]; route = int(a["RTE"])
    if route not in crossings: continue
    hit = next((v for start, v in NAMES[route].items() if a["NAME"].startswith(start)), None)
    if not hit: continue
    mile = to_mile(route, a["PM"].strip())
    # Each direction of the highway has its own bridge, so I average the two. If the same name shows up far away, it is a different street (Main St in Ripon and in Stockton).
    same = next((g for g in crossings[route].setdefault(hit, []) if abs(g[0] - mile) < .3), None)
    if same: same.append(mile)
    else: crossings[route][hit].append([mile])
assert all(any(v == k for k in crossings[r]) for r in NAMES for v in NAMES[r].values()), "a bridge name changed at Caltrans"
cross = {r: [[round(sum(m) / len(m), 2), name, kind] for (name, kind), groups in crossings[r].items() for m in groups] for r in crossings}
for (route, name), friendly in JUNCTIONS.items():
    mile = con.execute("SELECT mile FROM landmarks WHERE route = ? AND name = ?", (route, name)).fetchone()[0]
    cross[route].append([round(mile, 2), friendly, "street" if friendly == "Pershing Ave" else "highway"])
for r in cross: cross[r] = [c + [round(v, 5) for v in spot(r, c[0])] for c in sorted(cross[r])]

# ---------- 3. Town for each stretch: (first mile, where that is) ----------
TOWNS = {99: [(0, "in Ripon"), (3, "between Ripon and Manteca"), (4, "in Manteca"), (10, "between Manteca and Stockton"), (14, "in Stockton"), (23, "between Stockton and Lodi"),
              (28, "in Lodi"), (32, "in Acampo, just north of Lodi"), (35, "north of Acampo, near the Sacramento County line")],
         5: [(0, "south of Tracy, near the Stanislaus County line"), (3, "southeast of Tracy"), (11, "just east of Tracy"), (13, "in Lathrop, just west of the San Joaquin River"), (14, "in Lathrop"),
             (19, "in French Camp"), (23, "in Stockton"), (33, "in north Stockton"), (36, "between Stockton and Highway 12"), (39, "west of Lodi"), (45, "in Thornton, near the Sacramento County line")]}

# ---------- 4. A few things people recognize from the road ----------
# The airport and hospital positions come from Caltrans. The truck stops sit at the named exits. The port and zoo are approximate.
at = {(r, c[1]): c[3:] for r in cross for c in cross[r]}
MARKS = [["Stockton Airport", 37.8942, -121.2383], ["San Joaquin General Hospital", 37.8878, -121.2827], ["Port of Stockton", 37.951, -121.319], ["Micke Grove Zoo", 38.137, -121.271],
         ["Flying J and Love's truck stops", at[99, "Jack Tone Rd"][0] + .003, at[99, "Jack Tone Rd"][1] + .006], ["Flag City truck stops", at[5, "Hwy 12"][0] + .003, at[5, "Hwy 12"][1] + .006]]

# ---------- 5. Direction each crash's officer wrote down: 1 northbound, 2 southbound, 0 not given ----------
def direction(text):
    m = re.search(r"\b([NS])\s*/?\s*B\b|\b(NORTH|SOUTH)BOUND", text)
    return 0 if not m else 1 if (m.group(1) or m.group(2))[0] == "N" else 2
# This uses the same table and order as the crash list in data.js, so row 1 here is row 1 there.
dirs = [[r, round(m, 2), direction(t)] for r, m, t in con.execute("SELECT k.route, k.mile, c.primary_road FROM corridor_crashes k JOIN crashes c USING (crash_id) ORDER BY k.rowid")]

places = dict(
    crossings=cross, towns=TOWNS, marks=MARKS, direction="".join(str(d[2]) for d in dirs),
    streets=[[f["attributes"]["F_System"], [[round(y, 4), round(x, 4)] for x, y in path]] for f in streets for path in f["geometry"]["paths"] if len(path) > 1],
    urban=[[[round(y, 4), round(x, 4)] for x, y in max(f["geometry"]["rings"], key=len)] for f in urban])
SITE.joinpath("places.js").write_text("// Made by src/05_places.py. Do not edit by hand.\nwindow.PLACES = {\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in places.items()) + "\n};\n")
print("places", (SITE / "places.js").stat().st_size // 1024, "KB;", sum(map(len, cross.values())), "crossings;", dirs and f"{sum(d[2] > 0 for d in dirs)} of {len(dirs)} crashes have a direction")
if "-v" in sys.argv:
    for r in cross:
        for c in cross[r]: print(r, *c[:3])
# Just to be safe, check that the crash order really does match data.js.
rows = re.search(r'"crashes": \[\n(.*?)\n\]', SITE.joinpath("data.js").read_text(), re.S).group(1).split("\n")
assert [[c[0], c[10]] for c in (json.loads(x.rstrip(",")) for x in rows)] == [d[:2] for d in dirs], "crash order differs from data.js"
