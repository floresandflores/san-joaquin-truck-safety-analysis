"""Rebuilds the whole project: download, database, SQL, dashboard data and the Power BI file.
Usage:  python run_all.py            (downloads fresh data, so it needs internet)
        python run_all.py --offline  (uses the files already in raw/)"""
import subprocess, sys
from pathlib import Path
here = Path(__file__).parent; (here / "exports").mkdir(exist_ok=True)
steps = [["01_download.py", "raw"], ["02_build_database.py", "raw", "crashes.db"], ["03_run_sql.py", "crashes.db"], ["04_export.py", "crashes.db", "raw", "site", "exports"],
         ["05_places.py", "crashes.db", "raw", "site"]]
for script, *args in steps[1:] if "--offline" in sys.argv else steps:
    print("\n==", script); subprocess.run([sys.executable, str(here / "src" / script), *args], cwd=here, check=True)
