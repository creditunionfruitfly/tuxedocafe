/** 2700 K Planckian chromaticity (CIE xy .45931, .41066), converted to
 * linear sRGB and normalized to red = 1. These are not display/sRGB values. */
export const INCANDESCENT_RGB: [number, number, number] = [1, .41728, .10002];
export const INCANDESCENT_LUMINANCE = .2126 + .7152 * INCANDESCENT_RGB[1] + .0722 * INCANDESCENT_RGB[2];

/** The existing daytime lamps are unchanged. At night, additional practical
 * flux supplies both the overhead pools and the room's surface-scattered fill. */
export function pendantEmissionScale(practical: number, night: number): number {
  return .55 + 1.45 * practical + 6 * night;
}
