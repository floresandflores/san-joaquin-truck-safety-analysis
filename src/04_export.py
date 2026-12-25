"""Step 4. Write the files that the dashboard, 3D map and Power BI read. The analysis is already done by this point."""
import json, sqlite3, sys
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.worksheet.table import Table, TableStyleInfo
DB, RAW, SITE, OUT = map(Path, sys.argv[1:5])
con = sqlite3.connect(DB); con.row_factory = sqlite3.Row
q = lambda sql: [dict(r) for r in con.execute(sql)]

def label(h):
    """A short name for each mile. Uses the landmark inside it, or the cross street officers wrote down the most."""
    if " to " not in h["place"]:
        return h["place"].replace(", Stockton /", " /").replace(", Manteca /", " /").replace("SR-88 / Waterloo Rd / Cherokee Rd", "Waterloo Rd / Cherokee Rd")
    street = (h["top_cross_street"] or "").title().replace("Sr-", "SR-").replace("I-", "I-").replace("8 Mile", "Eight Mile")
    town = {(99, 4): ", Manteca", (5, 13): ", Lathrop"}.get((h["route"], h["segment"]), "")
    return f"Near {street}{town}" if street else h["place"]
segs = q("SELECT h.*, s.start_mile FROM hotspots h JOIN segments s USING (route, segment) ORDER BY route, segment")
for s in segs: s["label"] = label(s)
rob = {(r["route"], r["segment"]): r for r in q("SELECT * FROM hotspot_robustness")}
sure = {(r["route"], r["segment"]): r["confidence"] for r in q("SELECT * FROM hotspot_confidence")}      # strong, likely or borderline, from sql/08

# ---------- web data ----------
expo = {(e["route"], e["segment"], e["year"]): e for e in q("SELECT * FROM segment_exposure")}
SEV = ["Fatal", "Severe injury", "Other injury", "Property damage only"]
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
LIGHT = ["Daylight", "Dusk or dawn", "Dark, street lights on", "Dark, no working lights"]
WEATHER = ["Clear", "Cloudy", "Rain", "Fog", "Other"]
TYPES = [r["collision_type"] for r in q("SELECT collision_type FROM corridor_crashes GROUP BY 1 ORDER BY COUNT(*) DESC")]
pts = q("SELECT route, mile, latitude lat, longitude lon FROM road_points ORDER BY route, mile")
other = {}
for f in json.loads((RAW / "other_hwy.json").read_text())["features"]:
    a = f["attributes"]; other.setdefault(a["Route"], []).append((a["Odometer"], f["geometry"]["y"], f["geometry"]["x"]))
lines = []
for route, p in other.items():       # start a new line anywhere the highway has a gap
    p.sort(); line = [p[0]]
    for a, b in zip(p, p[1:]):
        if b[0] - a[0] > .3 or abs(b[1] - a[1]) + abs(b[2] - a[2]) > .02: lines.append([route, line]); line = []
        line.append(b)
    lines.append([route, line])
web = dict(
    average=segs[0]["average_rate"], severities=SEV, types=TYPES, days=DAYS, light=LIGHT, weather=WEATHER,
    exposure=q("SELECT * FROM highway_exposure"),
    segments=[dict(route=s["route"], seg=s["segment"], label=s["label"], place=s["place"], pm=s["start_postmile"], len=round(s["length_miles"], 2),
                   start=round(s["start_mile"], 2), hot=s["is_hotspot"], sure=sure.get((s["route"], s["segment"])), rate=round(s["rate"], 1), low=round(s["rate_low"], 1), high=round(s["rate_high"], 1), rank=s["rate_rank"],
                   miles=[round(expo[s["route"], s["segment"], y]["truck_miles"]) for y in range(2020, 2025)],
                   trucks=round(s["trucks_per_day"]),
                   alt=[rob[s["route"], s["segment"]][k] for k in ("rank_moving_trucks_only", "rank_per_vehicle_mile", "rank_injury_or_fatal", "count_rank")] if (s["route"], s["segment"]) in rob else None)
              for s in segs],
    # one short row per crash, in this order: route, segment, year, severity, hour, collision type, month, weekday, light, weather, exact mile
    crashes=[[c["route"], c["segment"], c["year"], SEV.index(c["severity"]), c["hour"], TYPES.index(c["collision_type"]),
              c["month"], DAYS.index(c["weekday"]), LIGHT.index(c["lighting"]), WEATHER.index(c["weather"]), round(c["mile"], 2)] for c in q("SELECT * FROM corridor_crashes")],
    road={r: [[p["mile"], round(p["lat"], 5), round(p["lon"], 5)] for p in pts if p["route"] == r] for r in (5, 99)},
    other=[[r, [[round(a[1], 4), round(a[2], 4)] for a in l[::4] + l[-1:]]] for r, l in lines if len(l) > 3],
    county=[[round(y, 4), round(x, 4)] for x, y in json.loads((RAW / "county.json").read_text())["features"][0]["geometry"]["rings"][0]],
    accuracy=[list(r.values()) for r in q("SELECT measure, year, our_value, official_value, percent_difference FROM accuracy_check")],
    funnel=[list(r.values()) for r in q("SELECT what, crashes FROM crash_funnel")])
(SITE / "data.js").write_text("// Made by src/04_export.py from crashes.db. Do not edit by hand.\nwindow.DATA = {\n" +
    ",\n".join(f"{json.dumps(k)}: " + ("[\n" + ",\n".join(json.dumps(x) for x in v) + "\n]" if isinstance(v, list) and k in ("segments", "crashes") else json.dumps(v)) for k, v in web.items()) + "\n};\n")

# ---------- Power BI workbook, with three tables that connect ----------
wb = Workbook(); wb.remove(wb.active)
def sheet(name, rows):
    ws = wb.create_sheet(name); ws.append(list(rows[0]))
    for r in rows: ws.append(list(r.values()))
    t = Table(displayName=name, ref=ws.dimensions); t.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True); ws.add_table(t)
    ws.freeze_panes = "A2"
    for col in ws.columns: ws.column_dimensions[col[0].column_letter].width = min(44, max(len(str(c.value or "")) for c in col[:60]) + 3)
    return ws
name = lambda r: "I-5" if r == 5 else "Highway 99"
from datetime import date
crash_rows = q("""SELECT crash_id, crash_date, year, month, weekday, hour, route, segment, severity, killed, injured,
                         collision_type, lighting, weather, latitude, longitude FROM corridor_crashes ORDER BY crash_date, crash_id""")
for r in crash_rows: r["segment_key"] = f'{r["route"]}-{r.pop("segment"):02d}'; r["crash_date"] = date.fromisoformat(r["crash_date"]); r["highway"] = name(r.pop("route"))
ws = sheet("Crashes", crash_rows)
sheet("Segments", [dict(segment_key=f'{s["route"]}-{s["segment"]:02d}', highway=name(s["route"]), mile=s["segment"], label=f'{name(s["route"])} mile {s["segment"]}: {s["label"]}',
      start_postmile=s["start_postmile"], length_miles=round(s["length_miles"], 3), is_hotspot="Yes" if s["is_hotspot"] else "No", five_year_rate=round(s["rate"], 1),
      rate_low=round(s["rate_low"], 1), rate_high=round(s["rate_high"], 1)) for s in segs])
sheet("Exposure", [dict(segment_key=f'{e["route"]}-{e["segment"]:02d}', year=e["year"], trucks_per_day=round(e["trucks_per_day"]), truck_miles=round(e["truck_miles"])) for e in expo.values()])
wb.save(OUT / "truck_crashes_powerbi.xlsx")
print("web data", (SITE / "data.js").stat().st_size // 1024, "KB;", len(crash_rows), "crashes exported")
for s in segs:
    if s["is_hotspot"]: print(s["rate_rank"], name(s["route"]), "mile", s["segment"], s["label"], s["crashes"], round(s["rate"]))
