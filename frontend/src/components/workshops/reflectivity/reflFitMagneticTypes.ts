// The stored form of a tilted or spin-flip fit's magnetic depth profile (split from reflFitRecord.ts to keep it under the module ceiling).

/** One sample's nuclear SLD, magnetic SLD and magnetisation angle (degrees) against depth, as stored. */
export interface SavedMagneticProfile {
  set?: string;
  /** The stack of a mixture this profile is ("stack 2 · 25.0 %"). */
  stack?: string;
  z: number[];
  nuclear: (number | null)[];
  magnetic: (number | null)[];
  angle: (number | null)[];
  total: number;
}
