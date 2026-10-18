import { describe, it, expect } from 'vitest';
import { lazy } from '../schemas/lazy';
import { union } from '../schemas/union';
import { literal } from '../schemas/literal';
import { object } from '../schemas/object';

// Isolated in its own minimal-import file (not alongside the fix3b object-ergonomics tests):
// the actual native call-stack headroom available when this test runs is sensitive to how
// much other code already ran/was imported in the same file, which shifts exactly where a
// physical RangeError happens to kick in and can mask the logical depth-counter bug behind a
// lucky stack overflow. Keeping this file minimal (same shape as the audit's calibration
// script) reproduces the bug deterministically at depths 1000-2000, well below where a real
// stack overflow occurs in this environment (~3000 for this recursion shape).

// Builds a recursive linked-list-shaped value `depth` levels deep: {tag:'node', next: {tag:'node', next: ... 'leaf' } }
function buildNested(depth: number): unknown {
  let node: unknown = 'leaf';
  for (let i = 0; i < depth; i++) {
    node = { tag: 'node', next: node };
  }
  return node;
}

// ── Fix 3a: union-based recursion must accumulate ctx.depth, not reset it per member ─────────

describe('post-ship audit fix 3a — union sub-context must inherit parent depth', () => {
  const Node: any = lazy(() => union([literal('leaf'), object({ tag: literal('node'), next: Node })]));

  // Warm up V8's JIT on the recursive parse path with small, cheap calls before the real
  // assertions. Un-warmed (interpreter/baseline) code uses measurably bigger per-call stack
  // frames than JIT-optimized code — without this, the very first deep call can hit a native
  // RangeError well below where the optimized path (and the audit's own findings) hits it,
  // which flips a "logical bug, no crash" case into a "lucky real crash, same symptom" case
  // and makes the test non-deterministic depending on run order.
  for (let i = 0; i < 50; i++) Node.safeParse(buildNested(50));

  // One `it()` per depth (not a for-loop inside a single `it()`) — a shared loop body adds
  // extra stack frames of its own, which also perturbs exactly when a lucky native RangeError
  // happens. Separate `it()`s is what the audit's calibration script used to get the clean,
  // reproducible result.
  for (const depth of [1000, 1500, 2000]) {
    it(`fails cleanly with max_depth_exceeded at depth ${depth} (was success:true before the fix)`, () => {
      const result = Node.safeParse(buildNested(depth));
      expect(result.success).toBe(false);
      if (!result.success) {
        // Each nested level re-wraps as its own `union` issue with its member attempts nested
        // under `unionErrors` — the `max_depth_exceeded` issue fired deep inside that recursive
        // structure, so walk the whole `unionErrors` tree to find it rather than checking only
        // the top-level issue.
        const codes: string[] = [];
        const walk = (issues: any[]): void => {
          for (const i of issues) {
            codes.push(i.code);
            for (const group of i.unionErrors ?? []) walk(group);
          }
        };
        walk(result.error.issues);
        expect(codes).toContain('max_depth_exceeded');
      }
    });
  }

  it('still correctly passes at depth 999 (no false positive from the fix)', () => {
    const result = Node.safeParse(buildNested(999));
    expect(result.success).toBe(true);
  });
});
