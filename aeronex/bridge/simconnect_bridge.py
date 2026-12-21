"""
AERONEX reference SimConnect bridge — PC ONLY (MSFS 2020 / MSFS 2024 on Windows).

!! Reference script. It has NOT been tested against a running simulator by the
!! AERONEX authors. Review it before use. Xbox and PlayStation 5 versions of MSFS
!! do not provide SimConnect, so this cannot work on consoles.

What it does: reads a few simulation variables through SimConnect and POSTs them
to AERONEX every INTERVAL seconds. AERONEX labels this data "LIVE SIM TELEMETRY".

Setup (on the simulator PC):
    py -m pip install SimConnect requests
    set AERONEX_URL=http://<aeronex-host>:3000
    set AERONEX_BRIDGE_TOKEN=<token from AERONEX Settings / Flight Tracking>
    py simconnect_bridge.py

The token authenticates only the telemetry endpoint. Keep it private and rotate
it in Settings if it leaks. Use HTTPS if AERONEX is reachable over the internet.
"""
import math
import os
import sys
import time

import requests
from SimConnect import SimConnect, AircraftRequests  # pip package "SimConnect" (Python-SimConnect, AGPL-3.0)

URL = os.environ.get("AERONEX_URL", "http://localhost:3000").rstrip("/") + "/api/tracking/telemetry"
TOKEN = os.environ.get("AERONEX_BRIDGE_TOKEN", "")
INTERVAL = float(os.environ.get("AERONEX_INTERVAL", "5"))
LB_TO_KG = 0.45359237


def read(aq, name):
    try:
        v = aq.get(name)
        return None if v is None else float(v)
    except Exception:
        return None


def main():
    if not TOKEN:
        sys.exit("Set AERONEX_BRIDGE_TOKEN (see AERONEX Settings).")
    sm = SimConnect()  # raises if the simulator is not running
    aq = AircraftRequests(sm, _time=1000)
    print(f"Connected to SimConnect. Posting to {URL} every {INTERVAL}s. Ctrl+C to stop.")
    session = requests.Session()
    session.headers["Authorization"] = f"Bearer {TOKEN}"
    while True:
        lat = read(aq, "PLANE_LATITUDE")
        lon = read(aq, "PLANE_LONGITUDE")
        if lat is not None and lon is not None:
            track = read(aq, "GPS_GROUND_TRUE_TRACK")  # radians
            fuel_lb = read(aq, "FUEL_TOTAL_QUANTITY_WEIGHT")  # pounds
            body = {
                "lat": lat,
                "lon": lon,
                "altitudeFt": read(aq, "PLANE_ALTITUDE"),
                "groundSpeedKt": read(aq, "GROUND_VELOCITY"),
                "trackTrue": (math.degrees(track) % 360) if track is not None else None,
                "fuelKg": fuel_lb * LB_TO_KG if fuel_lb is not None else None,
                "simulator": "MSFS (SimConnect)",
            }
            try:
                r = session.post(URL, json=body, timeout=10)
                if r.status_code != 200:
                    print("AERONEX rejected telemetry:", r.status_code, r.text[:200])
            except requests.RequestException as e:
                print("Could not reach AERONEX:", e)
        time.sleep(INTERVAL)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
