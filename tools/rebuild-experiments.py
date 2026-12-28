# SPDX-License-Identifier: GPL-3.0-only
"""Offline source verification for Motor Master ribbon and pressure records.

No external Python packages. Read only the narrow directory of downloaded
source files supplied by the caller. Never unpack untrusted ZIP paths.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
from statistics import fmean, pstdev
import xml.etree.ElementTree as ET
import zipfile

WORK = Path(__file__).resolve().parents[1] / "workbench"
# These are the original distribution files and B/C/D replicate sheets.
SHA = {
    "prime": "95c457de0ad4e28a1055772678cfcbbd5791d03efa7c18f73e80966a3004758a",
    "loss": "28d498cb65539e82f33607342665e7f3a41b9b1aecac4137c6b77da65378b602",
    "loop": "8fcf4db7119e0278fdd6b68e29d42200d0fd17a7620f3b1ad029c9901495fa48",
    "B0": "5d5cfb51ec85c6060f6dde7506b6b3b80ee24faf21f594c9891f0e5c0cf19386",
    "C0": "e22de54d0f65ee7c753681d3f230c67cfc58e83408442f75810e47a89f346516",
    "D0": "c4a62acdc9905eb866d7f1ef5b0e1e3a7c1bf8e6a5c5be302b0a070b80ddee7f",
    "B2": "47a837f1ee6998fdc4aaaabbd4dd831df94a5783b03f4d2bfb3a064a675d0e31",
    "C2": "b13e5fd316f2cb88700240bf942e224349452d778f6dab2c6c9db2a05da2896d",
    "D2": "33c85a4e92371b8b412da7ff2f3f7c25a95d609285e482134cfc582abe4521c7",
    "B4": "8a9999daa5736a90f7a280e1bc314739bbda93083ece9e153810fa165c0631af",
    "C4": "e52f6ef5ded5797ae2ae67e46113dfb0f7b45ac879fb5addccc3a548d73135a5",
    "D4": "aacc74a260ba1eb3d2c1c5ba5caaf46cc409350297f6c77c72d826e08794ce2b",
    "B6": "ea64b68d514cb1f95df02762c60f477650b16b0d68f83fbf75db22388ef67091",
    "C6": "25dd90f1e73b8f3ec0743968907f982b54faf87e71f19edf068963521f784767",
    "D6": "5e1712b282aac9d044fd5dde69d9b9b1b99871e1e74d76588f6b87086befd729",
    "B8": "b29396b723fd223a5281e3635c2850969903e062f0dbc3902b75ecbb861c411e",
    "C8": "7dd8b4d8d6eef20a2e2d8c5031057c223a24ebadbb3771beaef514eb215c29f0",
    "D8": "fd59955b0686742b17ac6b39daa96388a076497c7c9e2a4e9c87507a48dd88ac",
    "B10": "1aee34d167c1cb23de519734029a64f79860de0ad0997b04c68b94c74f187fa3",
    "C10": "9d721a462c0e16afab8570260fdb5ffb477d1ea74198d41c917aa882cb5364a9",
    "D10": "d9a827e5961c32200b3e1ff1b5fac572cf2efd104f456a09678d373853c8c1e6",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sources(folder):
    paths = {}
    wanted = {v: k for k, v in SHA.items()}
    for f in folder.rglob("*"):
        if (f.suffix.lower() not in {".zip", ".xlsx"} or f.is_symlink()
                or not f.is_file() or f.stat().st_size > 150000):
            continue
        digest = hashlib.sha256(f.read_bytes()).hexdigest()
        if digest in wanted:
            paths[wanted[digest]] = f
    missing = sorted(set(SHA) - paths.keys())
    require(not missing, "Missing or unexpected source hashes: " + ", ".join(missing))
    return paths


def sheet(path):
    """Only read the shared strings and cells in the pinned XLSX files."""
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(path) as z:
        strings = ["".join(item.itertext()) for item in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        xml = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    result = {}
    for cell in xml.iter(ns + "c"):
        value = cell.findtext(ns + "v")
        if value:
            result[cell.attrib["r"]] = strings[int(value)] if cell.get("t") == "s" else float(value)
    return result


def stress(files):
    summary = sheet(files["loss"])
    loops = sheet(files["loop"])
    require(summary["G5"] == "Compressive stress (MPa)" and
            summary["L5"] == "Power loss(W/Kg)" and summary["M5"] == "Standard deviation",
            "Unexpected pressure, loss or standard deviation columns")
    result = []
    for col, pressure in enumerate(range(0, 11, 2)):
        row = str(6 + col)
        require(summary["G" + row] == pressure, "Pressure mismatch")
        mean, std = summary["L" + row], summary["M" + row]
        values = []
        for group in "BCD":
            cells = sheet(files[group + str(pressure)])
            # B and C at 10 MPa have an extra column containing measured induction.
            column, = [c for c in "CDE" if cells.get(c + "1") == "Power loss (W/Kg)"]
            require(cells["A6"] == 1.7, "Unexpected excitation")
            values.append(cells[column + "6"])
        # Tolerance is half a unit in the last published decimal.
        reliable = abs(mean - fmean(values)) <= .000005 and abs(std - pstdev(values)) <= .000005
        if reliable:
            result.append([pressure, mean, std, values])

        # The field range and loop area do not agree with the tabulated properties.
        # Preserve the discrepancy for review. Never export or rescale the loops.
        x, y = "BDFHJL"[col], "CEGIKM"[col]
        require(loops[x + "2"] == str(pressure) + " MPa", "Loop order")
        pairs = [(loops[x + str(i)], loops[y + str(i)]) for i in range(4, 420)]
        require(all(math.isfinite(h + b) for h, b in pairs), "Invalid loop point")
        area = abs(sum((h1 + h2) * (b2 - b1) / 2
                       for (h1, b1), (h2, b2) in zip(pairs, pairs[1:] + pairs[:1])))
        peak = max(abs(h) for h, _ in pairs)
        require(peak < summary["H" + row], "Recheck peak field versus coercivity")
        print(f"{pressure:2} MPa: summary {mean:.5f}, repeats {fmean(values):.5f} W/kg, "
              f"implied density {60 * area / mean:.1f} kg/m3, keep loss = {reliable}")
    require([r[0] for r in result] == [0, 2, 4], "Recheck pressure conditions")
    return result


def ribbons(files):
    result = []
    frequencies = [50, 100, 200, 500, 1000, 2000]
    with zipfile.ZipFile(files["prime"]) as z:
        for sample, (code, thickness, density) in enumerate([
            ("Co67_HT_13.65um", 13.65, 7730), ("Co67_HT_d25um", 25, 7730),
            ("FMET_HT_d12.90um", 12.9, 7200), ("FMET_HT_d20.3um", 20.3, 7200)
        ], 1):
            root = "EMPIR 19ENG06 HEFMAG dataset " + code + "/"
            info = z.read(root + "readme.txt").decode("utf-8-sig")
            require(f"Sample {sample}" in info and str(density) in info and "J/m^3" in info,
                    "Unexpected ribbon units or source metadata")
            matrix = [[] for _ in frequencies]
            for peak in [50, 100, 200, 500]:
                filename = root + f"Jp_{peak}mT.txt"
                path, = [n for n in z.namelist() if n.lower() == filename.lower()]
                rows = z.read(path).decode("utf-8-sig").splitlines()
                # The sample 4 readme explicitly defines all four columns, including
                # the 500 mT file where 'A' replaces 'freq' and W denotes cycle loss.
                header = rows[0].split()
                if sample == 4 and peak == 500:
                    require(header == ["A", "mure", "muim", "WJm3"] and
                            "four columns: the frequency" in info, "Check sample 4 header")
                else:
                    require(header[:3] == ["freq", "mur", "mui"] and
                            header[3] in {"lossJm3", "loss_J/m^3"}, "Unexpected columns")
                for line in rows[1:]:
                    fields = line.split()
                    if not fields or fields[0] == "--":
                        continue
                    freq = float(fields[0])
                    if freq in frequencies:
                        require(len(fields) == 4, "Unexpected ribbon cell count")
                        energy = float(fields[3])
                        require(0 < energy < math.inf, "Missing ribbon energy")
                        matrix[frequencies.index(freq)].append(energy)
                require(all(len(row) == [50, 100, 200, 500].index(peak) + 1 for row in matrix),
                        "Missing or duplicate frequency")
            result.append([sample, thickness, density, matrix])
    return result


def update(name, values, write):
    path = WORK / name
    content = path.read_text(encoding="utf-8")
    start, end = "/* BEGIN EXPERIMENTS */", "/* END EXPERIMENTS */"
    require(content.count(start) == content.count(end) == 1, "Missing block " + name)
    rows = ",\n    ".join(json.dumps(r, allow_nan=False) for r in values)
    data = "[\n    " + rows + "\n  ]"
    expected = content.split(start)[0] + start + data + end + content.split(end)[1]
    if content != expected:
        require(write, "Data changed in " + name)
        path.write_bytes(expected.encode("utf-8"))
    print(f"Verified {name} ({len(values)} records)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Local directory with the 21 original input files")
    parser.add_argument("--write", action="store_true", help="Rewrite the two numeric blocks after validation")
    args = parser.parse_args()
    files = sources(args.folder)
    pressure, ribbon = stress(files), ribbons(files)
    update("open-stress.js", pressure, args.write)
    update("open-ribbon.js", ribbon, args.write)
