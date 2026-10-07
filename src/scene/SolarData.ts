// Approximate mean values from NASA planet fact pages. Day is the sidereal
// rotation period (negative for retrograde Venus); year is in Earth days.
// https://science.nasa.gov/mercury/facts/
// https://science.nasa.gov/venus/venus-facts/
// https://science.nasa.gov/earth/facts/
// https://science.nasa.gov/mars/facts/
// https://science.nasa.gov/saturn/facts/
// JPL J2000 orbital eccentricities (rounded):
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
export const SOLAR_DATA = {
  mercury: { radiusKm: 2440, dayHours: 59 * 24, yearDays: 88, eccentricity: 0.206, tiltDegrees: 2 },
  venus: { radiusKm: 6052, dayHours: -243 * 24, yearDays: 225, eccentricity: 0.007, tiltDegrees: 177 },
  earth: { radiusKm: 6378, dayHours: 23.9, yearDays: 365.25, eccentricity: 0.017, tiltDegrees: 23.4 },
  mars: { radiusKm: 3390, dayHours: 24.6, yearDays: 687, eccentricity: 0.093, tiltDegrees: 25 },
  saturn: { radiusKm: 60250, dayHours: 10.7, yearDays: 10756, eccentricity: 0.054, tiltDegrees: 26.73 }
} as const;

export type SolarBody = keyof typeof SOLAR_DATA;

// One rendered second represents eight hours of axial rotation. Orbital
// phases use a separate clock: one rendered second represents one Earth day.
// These are exhibit clocks, not an ephemeris or a common physical timescale.
export const ROTATION_HOURS_PER_SECOND = 8;
export const ORBIT_DAYS_PER_SECOND = 1;

export function axialSpeed(body: SolarBody): number {
  return 2 * Math.PI * ROTATION_HOURS_PER_SECOND / SOLAR_DATA[body].dayHours;
}

// Compress physical radii so small worlds remain legible and Saturn's rings
// fit the page. Scene positions and orbital path widths are editorial.
export function displayRadius(body: SolarBody): number {
  return Math.min(1.45, 0.45 + 0.65 * Math.sqrt(SOLAR_DATA[body].radiusKm / SOLAR_DATA.earth.radiusKm));
}
