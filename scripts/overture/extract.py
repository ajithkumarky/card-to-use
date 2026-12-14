#!/usr/bin/env python3
"""
Step 1 of the store-pack build: reads Overture Maps places (https://overturemaps.org, CDLA-Permissive-2.0) and writes one
raw file per region, one JSON array per line: [name, brand, lat, lon, confidence, top, primary]. Run on the owner's side
(.github/workflows/stores.yml), it handles no user data. Step 2 (scripts/build-packs.ts) turns the raw files into packs.

  python3 scripts/overture/extract.py --release 2026-11-18.0 --out raw [--only us-ri,uk] [--min-confidence 0.5]

The release is Overture's monthly one (omit it to use the newest). The files are read straight from Overture's public
bucket with pyarrow (anonymous): only the row groups whose bounding box touches the wanted countries are downloaded,
and only the columns used here.
"""
import argparse, json, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor
import pyarrow.fs as pafs
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__))
CATS = json.load(open(os.path.join(HERE, 'categories.json')))
KEEP_TOP = set(CATS['top'])
KEEP_PRIMARY = set(CATS['primary'])
SKIP = set(CATS['skip'])

BUCKET = 'overturemaps-us-west-2'
# (country code, boxes as xmin, ymin, xmax, ymax) the places of that country can fall in.
COUNTRIES = {
    'US': [(-125.1, 24.3, -66.8, 49.6), (-170, 51, -129, 72), (-161, 18.5, -154.5, 22.5)],
    'GB': [(-8.7, 49.8, 1.9, 60.95)],
    'IN': [(68.0, 6.0, 97.6, 37.2)],
}
US_STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()


def region_of(country, region):
    """The pack a place belongs to, or None. US places go by state ('US-CA' or 'CA')."""
    if country == 'GB':
        return 'uk'
    if country == 'IN':
        return 'in'
    if country == 'US' and region:
        code = region.split('-')[-1].upper()
        if code in US_STATES:
            return 'us-' + code.lower()
    return None


def latest_release(s3):
    infos = s3.get_file_info(pafs.FileSelector(f'{BUCKET}/release/', recursive=False))
    names = sorted(i.base_name for i in infos if re.match(r'\d{4}-\d{2}-\d{2}\.\d+$', i.base_name))
    if not names:
        sys.exit('No Overture release found')
    return names[-1]


def wanted(pf, rg, boxes):
    md = pf.metadata.row_group(rg)
    cols = {md.column(i).path_in_schema: md.column(i).statistics for i in range(md.num_columns)}
    st = [cols.get(k) for k in ('bbox.xmin', 'bbox.ymin', 'bbox.xmax', 'bbox.ymax')]
    if not all(s is not None and s.has_min_max for s in st):
        return True
    xmin, ymin, xmax, ymax = st[0].min, st[1].min, st[2].max, st[3].max
    return any(xmin <= bx2 and xmax >= bx1 and ymin <= by2 and ymax >= by1 for bx1, by1, bx2, by2 in boxes)


def read_file(path, s3, boxes, countries, min_conf, only, max_groups=None):
    out = {}
    pf = pq.ParquetFile(path, filesystem=s3, pre_buffer=True)
    cols = ['names', 'brand', 'taxonomy', 'confidence', 'operating_status', 'addresses', 'bbox']
    groups = [g for g in range(pf.metadata.num_row_groups) if wanted(pf, g, boxes)]
    for g in groups[:max_groups]:
        t = pf.read_row_group(g, columns=cols)
        for r in t.to_pylist():
            if (r['confidence'] or 0) < min_conf or r['operating_status'] in ('permanently_closed', 'temporarily_closed'):
                continue
            a = (r['addresses'] or [{}])[0] or {}
            country = a.get('country')
            if country not in countries:
                continue
            tx = r['taxonomy'] or {}
            hier = tx.get('hierarchy') or []
            top = hier[0] if hier else None
            primary = tx.get('primary')
            if primary in SKIP or not (primary in KEEP_PRIMARY or top in KEEP_TOP):
                continue
            name = ((r['names'] or {}).get('primary') or '').strip()
            if not name:
                continue
            rid = region_of(country, a.get('region'))
            if rid is None or (only and rid not in only):
                out.setdefault('_dropped', 0)
                out['_dropped'] += 1
                continue
            b = r['brand'] or {}
            brand = ((b.get('names') or {}).get('primary') or '').strip() or None
            bb = r['bbox']
            lat, lon = (bb['ymin'] + bb['ymax']) / 2, (bb['xmin'] + bb['xmax']) / 2
            out.setdefault(rid, []).append([name, brand, round(lat, 5), round(lon, 5), round(r['confidence'], 2), top, primary])
    return out, len(groups), pf.metadata.num_row_groups


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--release')
    ap.add_argument('--out', default='raw')
    ap.add_argument('--only', help='comma-separated region ids, e.g. us-ri,uk')
    ap.add_argument('--min-confidence', type=float, default=0.5)
    ap.add_argument('--files', type=int, help='only the first N parquet files (testing)')
    ap.add_argument('--max-groups', type=int, help='row groups per file (testing)')
    ap.add_argument('--threads', type=int, default=4)
    args = ap.parse_args()
    only = set(args.only.split(',')) if args.only else None
    s3 = pafs.S3FileSystem(anonymous=True, region='us-west-2')
    release = args.release or latest_release(s3)
    prefix = f'{BUCKET}/release/{release}/theme=places/type=place/'
    files = sorted(i.path for i in s3.get_file_info(pafs.FileSelector(prefix)) if i.path.endswith('.parquet'))
    if not files:
        sys.exit(f'No place files under {prefix}')
    if args.files:
        files = files[: args.files]
    countries = {'US', 'GB', 'IN'}
    if only:
        countries = {c for c, k in (('US', 'us-'), ('GB', 'uk'), ('IN', 'in')) if any(o.startswith(k) for o in only)}
    boxes = [b for c in countries for b in COUNTRIES[c]]
    os.makedirs(args.out, exist_ok=True)
    t0 = time.time()
    # Each file is appended to the region files as it finishes, so memory stays small.
    counts, dropped = {}, 0
    handles = {}
    def worker(f):
        return f, read_file(f, s3, boxes, countries, args.min_confidence, only, args.max_groups)
    with ThreadPoolExecutor(args.threads) as ex:
        for f, (out, used, total) in ex.map(worker, files):
            dropped += out.pop('_dropped', 0)
            for rid, rows in out.items():
                fh = handles.get(rid) or handles.setdefault(rid, open(os.path.join(args.out, rid + '.jsonl'), 'w'))
                for row in rows:
                    fh.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n')
                counts[rid] = counts.get(rid, 0) + len(rows)
            print(f'[{int(time.time() - t0):5d}s] {os.path.basename(f)[:13]}: {used}/{total} row groups, {sum(counts.values())} places so far', flush=True)
    for fh in handles.values():
        fh.close()
    json.dump({'release': release, 'counts': counts, 'noRegion': dropped, 'minConfidence': args.min_confidence}, open(os.path.join(args.out, 'meta.json'), 'w'))
    print(f'Release {release}: {sum(counts.values())} places in {len(counts)} regions; {dropped} had no state or country and were left out.')


if __name__ == '__main__':
    main()
