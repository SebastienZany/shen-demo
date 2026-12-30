/** What is carved on a sheet goes along whole when the sheet is laid flat; its swelling and its folds do not. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carvedOn, finestOn, withoutFolds } from '../measure/carving-on.ts';
import { netOf } from '../measure/flat.ts';
import type { Sculpture } from '../measure/sculpture.ts';

/** A sheet 400 m long and 80 wide, 24 m thick at its root and 12 at its rim: along it the rows, across it the skin from the upper root over the rim to the lower one. */
const STEP = 4,
  ROWS = 101,
  ACROSS = 49,
  WIDE = 80;
const at = (row: number, column: number): number => row * ACROSS + column,
  overOf = (column: number): number => 1 - (2 * column) / (ACROSS - 1);

/** `rises`: how far the sheet stands over its plane at a place; `swells`: how much thicker each half of it is; `carved`: how high the skin stands on the upper face. */
function sheet(rises: (s: number) => number, swells: (s: number) => number, carved: (s: number, out: number) => number): Sculpture {
  const position = new Float32Array(ROWS * ACROSS * 3),
    triangles: number[] = [];
  for (let row = 0; row < ROWS; row++)
    for (let column = 0; column < ACROSS; column++) {
      const over = overOf(column),
        out = WIDE * (1 - Math.abs(over)),
        half = (12 - 6 * (out / WIDE)) * Math.min(1, Math.abs(over) / 0.08),
        s = row * STEP,
        high = Math.sign(over) * (half + (half > 5 ? swells(s) : 0)) + rises(s) + (over > 0 ? carved(s, out) : 0);
      position.set([s, high, -out], at(row, column) * 3);
      if (row && column) {
        const [a, b, c, d] = [at(row - 1, column - 1), at(row, column - 1), at(row, column), at(row - 1, column)];
        triangles.push(a, b, c, a, c, d);
      }
    }
  const all = Uint32Array.from(triangles);
  return {
    position,
    sculpted: position,
    index: all,
    triangles: all,
    weld: Uint32Array.from({ length: ROWS * ACROSS }, (_, p) => p),
  } as unknown as Sculpture;
}

const own = Array.from({ length: ROWS * ACROSS }, (_, p) => p),
  /** Places away from all ends of the sheet and from its rim. */
  inside = own.filter((p) => {
    const [row, over] = [Math.floor(p / ACROSS), overOf(p % ACROSS)];
    return row > 20 && row < ROWS - 21 && Math.abs(over) > 0.25 && Math.abs(over) < 0.75;
  }),
  isUpper = (p: number): boolean => overOf(p % ACROSS) > 0,
  spread = (list: readonly number[]): number => Math.sqrt(list.reduce((sum, x) => sum + x * x, 0) / list.length),
  // ridges that run along the sheet, 26 m apart; a fold every 60 m, and a swelling every 250
  ridge = (_: number, out: number): number => 2 * Math.sin((2 * Math.PI * out) / 26),
  fold = (s: number): number => 5 * Math.sin((2 * Math.PI * s) / 60),
  swelling = (s: number): number => 5 * Math.sin((2 * Math.PI * s) / 250),
  flat = {
    along: Float64Array.from(own, (p) => Math.floor(p / ACROSS) * STEP),
    over: Float64Array.from(own, (p) => overOf(p % ACROSS)),
    wideM: WIDE,
  };
const told = (body: Sculpture): Float64Array => carvedOn(body, own, netOf(body, own), flat, 20, () => false);

test('ridges on one face are told whole', () => {
  const high = told(
      sheet(
        () => 0,
        () => 0,
        ridge,
      ),
    ),
    off = inside.filter(isUpper).map((p) => high[p]! - ridge(0, WIDE * (1 - Math.abs(overOf(p % ACROSS)))));
  assert.ok(spread(off) < 0.35, `of ridges 1.4 m high in the mean ${spread(off).toFixed(2)} m are missing`);
  assert.ok(spread(inside.filter((p) => !isUpper(p)).map((p) => high[p]!)) < 0.35, 'nothing is carved on the lower face');
});

test('a fold, in which both faces go together, and a long swelling are no carving, and do not hide any', () => {
  for (const [name, rises, swells] of [
    ['fold', fold, () => 0],
    ['swelling', () => 0, swelling],
  ] as const) {
    const plain = told(sheet(rises, swells, () => 0));
    assert.ok(
      spread(inside.map((p) => plain[p]!)) < 0.6,
      `of a ${name} 3.5 m high in the mean ${spread(inside.map((p) => plain[p]!)).toFixed(2)} m are taken for carving`,
    );
    const both = told(sheet(rises, swells, ridge)),
      off = inside.filter(isUpper).map((p) => both[p]! - ridge(0, WIDE * (1 - Math.abs(overOf(p % ACROSS)))));
    assert.ok(spread(off) < 0.8, `beside a ${name} ridges are told wrong by ${spread(off).toFixed(2)} m`);
  }
});

test('the finest lines come to lie on the other form as high as they were, turned along with it', () => {
  const line = (_: number, out: number): number => 1.5 * Math.sin((2 * Math.PI * out) / 14),
    body = sheet(
      () => 0,
      () => 0,
      line,
    ),
    // the same sheet, bent upward like a gutter along its length
    bent = (x: number, y: number, z: number): readonly [number, number, number] => [
      x,
      y * Math.cos(z / 90) + 90 * (1 - Math.cos(z / 90)),
      y * Math.sin(-z / 90) + 90 * Math.sin(z / 90),
    ],
    smooth = sheet(
      () => 0,
      () => 0,
      () => 0,
    ).position,
    to = new Float64Array(smooth.length);
  for (let p = 0; p < smooth.length; p += 3) to.set(bent(smooth[p]!, smooth[p + 1]!, smooth[p + 2]!), p);
  const laid = finestOn(body, own, netOf(body, own), to, 10, () => false),
    off = inside.map((p) => {
      const should = bent(body.position[p * 3]!, body.position[p * 3 + 1]!, body.position[p * 3 + 2]!);
      return Math.hypot(...should.map((x, c) => laid[p * 3 + c]! - x));
    });
  assert.ok(spread(off) < 0.3, `lines 1.1 m high in the mean lie ${spread(off).toFixed(2)} m off`);
});

test('where the finest would push points past their neighbors it gives way, only there and only as far as it must', () => {
  const none = (): number => 0,
    even = sheet(none, none, none),
    net = netOf(even, own),
    form = Float64Array.from(even.position),
    middle = ((ROWS - 1) / 2) * STEP,
    /** On the upper face rows of points 4 m apart are pushed along by up to 12 m. */
    pushed = (p: number): number => {
      const over = overOf(p % ACROSS);
      return over > 0.3 && over < 0.7 ? 12 * Math.exp(-(((form[p * 3]! - middle) / 6) ** 2)) : 0;
    },
    whole = form.map((x, i) => x + (i % 3 ? 0 : pushed(Math.floor(i / 3)))),
    laid = withoutFolds(net, form, form, whole),
    /** How many faces look the other way than on the even sheet. */
    turned = (places: Float64Array): number =>
      net.faces.filter(([a, b, c]) => {
        const area = (q: Float64Array): number =>
          (q[b * 3]! - q[a * 3]!) * (q[c * 3 + 2]! - q[a * 3 + 2]!) - (q[c * 3]! - q[a * 3]!) * (q[b * 3 + 2]! - q[a * 3 + 2]!);
        return area(places) * area(form) < 0;
      }).length,
    kept = own.filter((p) => pushed(p) > 1).map((p) => (laid[p * 3]! - form[p * 3]!) / pushed(p));
  assert.ok(turned(whole) > 10, 'whole, it folds');
  assert.equal(turned(laid), 0);
  assert.ok(Math.min(...kept) > 0.15, `of the way ${(Math.min(...kept) * 100).toFixed(0)} percent are left where it is least`);
  for (const p of own) if (Math.abs(form[p * 3]! - middle) > 60) assert.equal(laid[p * 3], whole[p * 3]);
});
