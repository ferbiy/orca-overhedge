# Gate: upstream neighbours

`gate.sh` (on orca-ide, `~/overhedge-build/scripts`) runs only the fork's own test files, the
ones that differ from upstream. A fork change can still break an upstream test without touching
it. Build 62 did exactly that: the external inbox added `externalInbox.*` methods to a lazily
loaded group that only matched `agent.`, and the upstream
`src/main/runtime/rpc/methods/lazy-rpc-method-registry.test.ts` failed for it. The gate never ran
that test.

The fix is a `neighbours` step after `tests`. It runs the upstream test files around what the
change touches.

- **Import rings.** `gate-neighbours.py` reads every `src/` file's imports: relative paths,
  `@/` and `@renderer/`, `import()`, `vi.mock()` and `require()`. It then takes the test files
  that import a source file changed since the gate's base directly (ring 1), or through one
  other file (ring 2).
- **Fixed list.** `gate-neighbours-fixed.txt` holds registry and contract tests that see the
  whole RPC and CLI surface without importing the changed file: the lazy method registry, the
  teammate rules, CLI argument parsing and CLI help.
- **Skip list.** `gate-neighbours-skip.txt` lists upstream tests that fail in the gate container
  at upstream itself, each with its reason.
- **Left out.** The fork's own tests already run in `tests`, so they are not repeated, and
  `*.performance.test.ts` files are skipped.
- **Cap.** The list holds at most `GATE_NEIGHBOURS_MAX` files (default 40). The fixed list
  comes first, then ring 1, then ring 2.

The changed files are computed from the gate's **base** (the merge base with `overhedge/main`,
or the previous release tag), not from upstream. The step looks at the change under review, so a
small change runs a few files.

## Numbers

All measured in `node:24` with `--cpus 6` on orca-ide, the same limits the gate host uses. The
wall time includes vitest start-up.

| Change | Changed src files | Ring 1 + ring 2 tests | Run | Time | Result |
|---|---|---|---|---|---|
| external inbox (`01702f229d..06a98cd117`, build 62) | 28 | 10 + 37 | 35 | 196 s | **fails** `lazy-rpc-method-registry.test.ts`; the other 34 pass |
| `ei-smoke-fix` (`06a98cd117..c8efed7f09`) | 1 | 0 + 2 | 4 | about 60-90 s | passes (`lazy-rpc-method-registry.test.ts` passes with the fix) |
| port (whole fork vs `v1.4.291`) | 399 | 185 + 429 | 40 (capped) | about 3.5 min | n/a |

- The extra gate time is at most about 3.5 min (40 files), and about 1-3 min for a typical
  change.
- The import walk itself takes about 9 s.
- On 06a98cd117 the step fails exactly on the bug that build 62 shipped.
- `switch-off-frame-stream.test.ts` (ring 2 for `lazy-rpc-method-groups.ts`) times out after
  30 s at `v1.4.291` too, in the same container. It is the first entry of the skip list.

## Install (on orca-ide, after the owner agrees)

```sh
cp scripts/overhedge/gate/gate-neighbours.py \
   scripts/overhedge/gate/gate-neighbours-fixed.txt \
   scripts/overhedge/gate/gate-neighbours-skip.txt ~/overhedge-build/scripts/
cd ~/overhedge-build && patch -p0 < <checkout>/scripts/overhedge/gate/gate-ci-scripts.patch
```

What the patch changes:

- `gate.sh`:
  - adds `neighbours` to `STEPS`;
  - writes `changed-since-base.txt`, `neighbours.txt` and `neighbours-stats.txt` into the run
    directory and counts `NEIGHBOUR_FILES=` in `meta.env`;
  - copies `neighbours.txt` to the remote gate host with the other inputs.
- `gate-inside.sh`:
  - runs the list with the same vitest config as `tests`;
  - skips the step when install fails.

A `neighbours` failure fails the gate like any other step. The patch applies to the current
scripts (`patch --dry-run` is clean) and both scripts pass shellcheck.
