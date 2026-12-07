#!/usr/bin/env python3
"""gate-neighbours.py <repo> <changed-files-list> [--depth N] [--fixed FILE] [--exclude LIST]
                     [--skip FILE] [--max N] [--stats]

Prints the upstream test files gate.sh should run besides the fork's own: every *.test.ts(x)
under src/ that imports (directly, or through at most N-1 other files; default N=1) a non-test
file the fork changed, plus the fixed list (registry, catalog and contract tests that see the
whole RPC/CLI surface without importing the changed file). Test files in --exclude (the fork's
own, already run) and in --skip (upstream tests that fail in the gate container at upstream
itself, each with its reason) are left out. --max caps the list: the fixed list first, then the
direct importers, then the second ring, each in path order; what is cut is counted in --stats.
Reads files only; never runs anything.
"""
import os
import re
import sys

SPEC = re.compile(
    r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*|\brequire\(\s*)['"]([^'"\n]+)['"]"""
)
EXTS = ('.ts', '.tsx', '.mts', '.js', '.mjs', '.json')
TEST = re.compile(r'\.test\.tsx?$')
# Timing benchmarks are left out: they measure the machine, not the change, and a busy gate
# host makes them flaky.
SKIP = re.compile(r'\.performance\.test\.tsx?$')


def args():
    a = sys.argv[1:]
    opts = {'depth': 1, 'fixed': None, 'exclude': None, 'skip': None, 'max': 0, 'stats': False}
    pos = []
    while a:
        x = a.pop(0)
        if x in ('--depth', '--max'):
            opts[x[2:]] = int(a.pop(0))
        elif x in ('--fixed', '--exclude', '--skip'):
            opts[x[2:]] = a.pop(0)
        elif x == '--stats':
            opts['stats'] = True
        else:
            pos.append(x)
    if len(pos) != 2:
        sys.exit(__doc__)
    return pos[0], pos[1], opts


def lines(path):
    if not path:
        return []
    with open(path) as f:
        # A line may carry a reason after the path: "<path>  # why".
        return [l.split('#', 1)[0].strip() for l in f if l.split('#', 1)[0].strip()]


def main():
    repo, changed_list, o = args()
    os.chdir(repo)
    files = []
    for root, dirs, names in os.walk('src'):
        dirs[:] = [d for d in dirs if d not in ('node_modules', 'out', 'dist')]
        files += [os.path.join(root, n) for n in names if n.endswith(EXTS[:5])]
    known = set(files)

    def resolve(src, spec):
        if spec.startswith('.'):
            base = os.path.normpath(os.path.join(os.path.dirname(src), spec))
        elif spec.startswith('@/') or spec.startswith('@renderer/'):
            base = os.path.join('src/renderer/src', spec.split('/', 1)[1])
        else:
            return None
        for cand in (base, *(base + e for e in EXTS), *(os.path.join(base, 'index' + e) for e in EXTS)):
            if cand in known:
                return cand
        return None

    importers = {}
    for f in files:
        try:
            text = open(f, encoding='utf-8', errors='replace').read()
        except OSError:
            continue
        for spec in SPEC.findall(text):
            r = resolve(f, spec)
            if r:
                importers.setdefault(r, set()).add(f)

    changed = [c for c in lines(changed_list) if c in known and not TEST.search(c)]
    frontier, seen = set(changed), set(changed)
    rings = []
    for _ in range(o['depth']):
        nxt, ring = set(), set()
        for f in frontier:
            for imp in importers.get(f, ()):
                if TEST.search(imp):
                    if not SKIP.search(imp):
                        ring.add(imp)
                elif imp not in seen:
                    seen.add(imp)
                    nxt.add(imp)
        frontier = nxt
        rings.append(ring)
    fixed = [t for t in lines(o['fixed']) if os.path.exists(t)]
    drop = set(lines(o['exclude'])) | set(lines(o['skip']))
    ordered, picked = [], set()
    for group in [fixed, *rings]:
        for t in sorted(group):
            if t not in picked and t not in drop:
                picked.add(t)
                ordered.append(t)
    cut = ordered[o['max']:] if o['max'] else []
    out = sorted(ordered[:o['max']] if o['max'] else ordered)
    for t in out:
        print(t)
    if o['stats']:
        found = set(fixed).union(*rings)
        print(f'changed={len(changed)} rings={"+".join(str(len(r)) for r in rings)} '
              f'fixed={len(fixed)} dropped={len(drop & found)} cut={len(cut)} run={len(out)}',
              file=sys.stderr)


main()
