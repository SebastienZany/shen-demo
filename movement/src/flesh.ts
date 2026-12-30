/**
 * Owns: what flesh and water are like, in numbers, each with where it comes from.
 *   Moduli are told over density times g times length: 1 is 16 million Pa on 1,640 m and 39 thousand Pa on 4 m. So the great
 *   one is made of firmer flesh than the small one and moves like him, only slower.
 * Does not own: the measures of the sculpture (../measure/), the shape of the ripple (nerve.ts), what the numbers do (fin.ts, limb.ts).
 */
/** The flesh of the fins. No number belongs to a place. */
export interface Flesh {
  /** Along the rays, where the fibers run, and along the fin, where they do not. */
  readonly acrossModulus: number;
  readonly alongModulus: number;
  /** What the muscles add across, about the shape they are told. */
  readonly heldModulus: number;
  /** Drawn long it gets firm: stress = modulus (exp(firmness strain) - 1) / firmness (Fung 1967). */
  readonly firmness: number;
  /** Scaled s by which the flesh lags behind its own form: the loss in it. */
  readonly lagScaledS: number;
  /** Against the water. */
  readonly density: number;
  /** How firmly flesh presses where it touches: against the stiffness with which a ray bends. */
  readonly touch: number;
}

export interface Water {
  /** Drag of a waving ribbon across itself, fitted to a published flow (Shirgaonkar and others 2008). */
  readonly dragAcross: number;
  readonly dragAlong: number;
}

/** The flesh of arms, feelers and whiskers, and the water against them. */
export interface LimbFlesh {
  /** Stiffness of soft flesh, and what the muscles add when they all pull (moduli in the unit of fin.ts). */
  readonly soft: number;
  readonly held: number;
  readonly lagScaledS: number;
  readonly density: number;
  /** Drag of a round limb across the stream; along it, per skin. */
  readonly dragAcross: number;
  readonly dragAlong: number;
}

/**
 * Chosen: firm enough across for a fin of his thickness to stand out by itself in water, six times softer along it (a fin's
 * fibers run across: Kier and others 1989, on cuttlefish); the muscles hold twenty times as firmly as the flesh at rest, so
 * that the water shifts the ripple by no more than a hundredth of a beat (tools/sine.ts). Loss and firmness: usual for soft
 * tissue. Density: he is as heavy as water, as cuttlefish are.
 */
export const FLESH: Flesh = {
  acrossModulus: 3,
  alongModulus: 0.5,
  heldModulus: 60,
  firmness: 6,
  lagScaledS: 0.02,
  density: 1,
  touch: 0.05,
};
/** Across: fitted to the push that a rippling ribbon fin was found to give (tools/ribbon.ts). Along: friction of a rough plate, usual value. */
export const WATER: Water = { dragAcross: 3.2, dragAlong: 0.01 };
/** Chosen like the fin; drag of a long round rod across a stream: textbook value for coarse flow. */
export const LIMB: LimbFlesh = { soft: 3, held: 20, lagScaledS: 0.05, density: 1, dragAcross: 1.1, dragAlong: 0.01 };
