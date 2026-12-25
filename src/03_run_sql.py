"""Step 3. Run the SQL files on the database, in order."""
import sqlite3, sys
from pathlib import Path
con = sqlite3.connect(sys.argv[1])
for name in ("01_truck_crashes", "02_segments", "03_hotspots", "04_accuracy_checks", "05_sensitivity", "07_patterns", "08_second_look"):
    con.executescript((Path(__file__).parent.parent / "sql" / f"{name}.sql").read_text()); print("ran", name)
con.commit()
