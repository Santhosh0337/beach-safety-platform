"""Extract local directed lines from the official OSM WGS84 coastline shapefile.

Requires PyShp (pip install pyshp). No network access. Never reverses or clips lines.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path

import shapefile

SOURCE = 'https://osmdata.openstreetmap.de/data/coastlines.html'


def extract(path, boxes):
    elements = []
    with shapefile.Reader(str(path)) as reader:
        if reader.shapeType != shapefile.POLYLINE:
            raise ValueError('Expected the WGS84 coastline polyline shapefile')
        for shape in reader.iterShapes():
            if shape.shapeType == shapefile.NULL:
                continue
            west, south, east, north = shape.bbox
            if not any(west <= e and east >= w and south <= n and north >= s
                       for w, s, e, n in boxes):
                continue
            boundaries = list(shape.parts) + [len(shape.points)]
            for start, end in zip(boundaries, boundaries[1:]):
                points = shape.points[start:end]
                if len(points) < 2:
                    continue
                if not all(math.isfinite(x) and math.isfinite(y) and abs(x) <= 180 and abs(y) <= 90 for x, y in points):
                    raise ValueError('Invalid WGS84 coordinates; check the downloaded projection')
                elements.append({'type': 'way', 'id': len(elements) + 1,
                                 'tags': {'natural': 'coastline'},
                                 'geometry': [{'lon': x, 'lat': y} for x, y in points]})
    return elements


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shp', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--bbox', nargs=4, type=float, action='append', required=True,
                        metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'))
    parser.add_argument('--confirm-osm-wgs84', action='store_true', required=True,
                        help='Confirm the input is the unmodified official WGS84 coastline lines download')
    args = parser.parse_args()
    for w, s, e, n in args.bbox:
        if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
            parser.error('Invalid WGS84 bounding box')
    prj = args.shp.with_suffix('.prj').read_text(encoding='utf-8').upper()
    if not prj.lstrip().startswith(('GEOGCS[', 'GEOGCRS[')) or not any(x in prj for x in ('WGS_1984', 'WGS 84', 'WGS_84')):
        parser.error('Expected geographic WGS84 .prj; do not use Mercator download')
    elements = extract(args.shp, args.bbox)
    digest = hashlib.sha256()
    with args.shp.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    with args.output.open('x', encoding='utf-8') as stream:
        json.dump({'source': SOURCE, 'crs': 'EPSG:4326', 'direction': 'land-left',
                   'sha256': digest.hexdigest(), 'elements': elements}, stream, allow_nan=False)
    print(f'Extracted {len(elements)} directed line parts. Local IDs are not OSM way IDs.')


if __name__ == '__main__':
    main()
