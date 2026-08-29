/**
 * Money is carried as an integer count of the currency's minor unit, never as a
 * float. Rates that operators type (price per gram, hourly rate) stay
 * fractional right up to the single rounding step at the end of a calculation.
 */

/** Currencies whose minor unit is not 1/100. Anything unlisted is assumed to be. */
const MINOR_UNIT_EXPONENTS: Record<string, number> = {
  IRR: 0,
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  BHD: 3,
  KWD: 3,
  OMR: 3,
  TND: 3,
};

export function minorUnitExponent(currency: string): number {
  return MINOR_UNIT_EXPONENTS[currency.toUpperCase()] ?? 2;
}

export function minorUnitsPerMajor(currency: string): number {
  return 10 ** minorUnitExponent(currency);
}

/** Converts a human-entered major amount ("12.50") to minor units. */
export function toMinor(major: number, currency: string): number {
  return Math.round(major * minorUnitsPerMajor(currency));
}

/**
 * Like toMinor but keeps the fraction. For rate columns (price per gram, hourly
 * rate) an operator types a major amount that is legitimately sub-cent per
 * unit, and rounding it here would quietly destroy the precision.
 */
export function toMinorPrecise(major: number, currency: string): number {
  return major * minorUnitsPerMajor(currency);
}

export function toMajor(minor: number, currency: string): number {
  return minor / minorUnitsPerMajor(currency);
}

export function formatMoney(minor: number, currency: string, locale = "en-US"): string {
  const exponent = minorUnitExponent(currency);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    }).format(toMajor(minor, currency));
  } catch {
    // Unknown or non-ISO currency code -- fall back to a plain number + code.
    return `${toMajor(minor, currency).toFixed(exponent)} ${currency.toUpperCase()}`;
  }
}

/** Rounds half away from zero, so 0.5 minor units never silently disappears. */
export function roundMinor(value: number): number {
  return value < 0 ? -Math.round(-value) : Math.round(value);
}
