# C-699: the morning brief. The words are written by daemons-companion's seer/hermes/daemons_mcp.py `brief`;
# this job only delivers them (no model).
import os, subprocess, sys
bridge = os.path.expanduser("~/Projects/daemons-companion/seer/hermes/daemons_mcp.py")
r = subprocess.run(["/usr/bin/python3", bridge, "brief"], capture_output=True, text=True, timeout=180)
sys.stdout.write(r.stdout if r.returncode == 0 else f"The morning brief could not be made today ({r.returncode}).\n")
