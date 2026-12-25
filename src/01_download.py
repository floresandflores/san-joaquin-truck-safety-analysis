"""Step 1. Download the San Joaquin County records from the official sources.
The CHP crash data (CCRS) comes from data.ca.gov, and the maps and truck counts come from Caltrans."""
import json, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
RAW = Path(sys.argv[1]); RAW.mkdir(parents=True, exist_ok=True)
API = "https://data.ca.gov/api/3/action/datastore_search"
CRASH = {2020:"a2e0605d-0695-4bce-806d-4d0dda7ace68",2021:"d08692e2-6d36-487e-bca0-28cd127a626f",
 2022:"7828780b-117b-455e-9275-986ad3ffde50",2023:"436642c0-cd04-4a4c-b45e-564b66437476",2024:"f775df59-b89b-4f82-bd3d-8807fa3a22a0"}
PARTY = {2020:"ebfed5da-82d6-4af2-bf40-b9516d7935a9",2021:"754fe00c-f3bf-4f2f-80d0-ed4aa7b89b77",
 2022:"9ef51178-51cb-4939-9344-2d0907740580",2023:"84376be5-548b-44e3-8ebc-73e8a2ca9945",2024:"93892d36-017b-4a2a-bc0b-f1f385060b96"}
INJURED = {2020:"459a4ce9-2a2a-4c50-a3fc-cfd6d4cbfa6e",2021:"616a9850-27cb-4012-b6e7-90a2e495900a",
 2022:"2d9e8bef-d5a2-402e-82eb-6386ad4d09f7",2023:"1dfc36fa-a5dd-4616-b9b0-ff55699e299a",2024:"a36a0078-d7e1-4244-8337-0a59433c9b84"}
SHS = {2021:"81f65f4c-e688-484c-a77e-10ea6333d843",2022:"2c55a6d0-776f-4cd6-acd9-768913d90f2f",
 2023:"3e6e240d-9467-401f-abf0-4c93098f0249",2024:"3d19ff66-bd64-496e-90a0-90dc9deab303"}

def post(body):
    for attempt in range(5):
        try:
            req = urllib.request.Request(API, json.dumps(body).encode(), {"Content-Type":"application/json"})
            return json.load(urllib.request.urlopen(req, timeout=100))["result"]
        except Exception as e:
            err = e; time.sleep(2 * 2**attempt)
    raise RuntimeError(f"failed: {err}")

def pull(resource, filters):
    """Keep asking for the next page of rows until I have as many as the server says there are."""
    rows, page = [], 5000
    while True:
        r = post({"resource_id":resource,"filters":filters,"limit":page,"offset":len(rows),"sort":"_id"})
        rows += r["records"]
        if not r["records"] or len(rows) >= r["total"]: break
    assert len(rows) == r["total"], (resource, len(rows), r["total"])
    return rows

def save(name, rows): (RAW/name).write_text(json.dumps(rows)); print(name, len(rows), flush=True)

def year(y):
    crashes = pull(CRASH[y], {"County Code": 39}); save(f"crashes_{y}.json", crashes)
    ids = [c["Collision Id"] for c in crashes]
    parties = []
    for i in range(0, len(ids), 1000): parties += pull(PARTY[y], {"CollisionId": ids[i:i+1000]})
    save(f"parties_{y}.json", parties)
    hurt = [c["Collision Id"] for c in crashes if c["NumberInjured"] or c["NumberKilled"]]
    people = []
    for i in range(0, len(hurt), 1000): people += pull(INJURED[y], {"CollisionId": hurt[i:i+1000]})
    keep = ("InjuredWitPassId", "CollisionId", "ExtentOfInjuryCode", "InjuredPersonType", "IsWitnessOnly")   # I skip ages, names and race on purpose
    save(f"injured_{y}.json", [{k: p[k] for k in keep} for p in people])

def gis(layer, where, name):
    rows = []
    while True:
        q = urllib.parse.urlencode({"where":where,"outFields":"*","outSR":4326,"f":"json","resultOffset":len(rows),"orderByFields":"OBJECTID"})
        r = json.load(urllib.request.urlopen(f"https://gisdata.dot.ca.gov/arcgis/rest/services/CHhighway/{layer}/MapServer/0/query?{q}", timeout=100))
        rows += r["features"]
        if not r.get("exceededTransferLimit"): break
    save(name, rows)

def fetch(url, name):
    """Save one file exactly how it was published."""
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    (RAW/name).write_bytes(urllib.request.urlopen(req, timeout=100).read()); print(name, flush=True)

CENSUS = "https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/census/"
TRUCKS = {2020:"aadt/2020-truck-aadt.xlsx",2021:"2021/2021-truck-aadtt-ca.xlsx",2022:"2022/2022-truck-aadt.xlsx",
          2023:"2023/2023-truck-aadt-a11y.xlsx",2024:"2024/2024-truck-aadt-a11y.xlsx"}
GIS = "https://gisdata.dot.ca.gov/arcgis/rest/services/"
COUNTY = GIS + "CHboundary/County_Boundaries/MapServer/0/query?where=NAME10%3D'San+Joaquin'&outFields=NAME10&outSR=4326&maxAllowableOffset=0.002&geometryPrecision=5&f=json"
OTHER = GIS + "CHhighway/SHN_Postmiles_Tenth/MapServer/0/query?where=County%3D'SJ'+AND+Direction+IN+('NB','EB')+AND+Route+NOT+IN+(5,99)&outFields=Route,PM,PMPrefix,Odometer&outSR=4326&f=json"

jobs = [lambda y=y: year(y) for y in CRASH]
jobs += [lambda y=y: save(f"shs_county_{y}.json", post({"resource_id":SHS[y],"limit":5000})["records"]) for y in SHS]
jobs += [lambda: gis("SHN_Postmiles_Tenth","County='SJ' AND Route IN (5,99)","postmiles.json"),
         lambda: fetch(COUNTY, "county.json"), lambda: fetch(OTHER, "other_hwy.json"),
         lambda: gis("Traffic_AADT","CNTY LIKE 'SJ%'","traffic_gis.json")]
jobs += [lambda y=y: fetch(CENSUS + TRUCKS[y], f"truck_{y}.xlsx") for y in TRUCKS]
with ThreadPoolExecutor(6) as ex:
    for f in [ex.submit(j) for j in jobs]: f.result()      # if one download fails, everything stops
