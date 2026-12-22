// The moon as it looks on a given night.
const MONTH = 29.530588853; // days between new moons
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** How full it is (0 to 1), and whether the point x, y of a unit disc is lit. */
export const moon = (date: number) => {
  const age = (((date - NEW_MOON) / 864e5 / MONTH) % 1 + 1) % 1;
  const edge = Math.cos(2 * Math.PI * age);
  // ponytail: as seen from the northern hemisphere; mirrored in the southern.
  const side = age < 0.5 ? 1 : -1;
  return {
    full: (1 - edge) / 2,
    lit: (x: number, y: number) => x * side > edge * Math.sqrt(Math.max(0, 1 - y * y)),
  };
};
