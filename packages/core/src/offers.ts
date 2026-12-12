/**
 * Offer comparison. All amounts are annual, in the offer's currency. The fields follow how
 * Indian offer letters break down CTC, but work for any country (leave the India-only ones at 0).
 */
export interface OfferInput {
  base: number;
  /** Target variable / performance bonus. */
  variable: number;
  /** Expected payout of the variable, in percent of target. */
  variablePayout: number;
  joiningBonus: number;
  /** Equity (ESOP/RSU) value vesting per year. */
  equityAnnual: number;
  /** Employer's provident-fund contribution (usually 12% of basic). */
  employerPf: number;
  gratuity: number;
  insurance: number;
  otherBenefits: number;
}

export interface OfferSummary {
  /** The headline number most letters quote (excludes one-time joining bonus). */
  ctc: number;
  /** Cash you can count on every year: base + expected variable. */
  annualCash: number;
  /** Year-one value including joining bonus and equity. */
  firstYearValue: number;
  /** Monthly in-hand before income tax: base minus your own PF (matched to the employer's), ÷ 12. */
  monthlyInHandPreTax: number;
  /** Share of CTC that isn't regular cash (PF, gratuity, insurance, perks, unpaid variable). */
  nonCashShare: number;
}

export function summarizeOffer(o: OfferInput): OfferSummary {
  const expectedVariable = (o.variable * o.variablePayout) / 100;
  const ctc = o.base + o.variable + o.equityAnnual + o.employerPf + o.gratuity + o.insurance + o.otherBenefits;
  const annualCash = o.base + expectedVariable;
  const firstYearValue = annualCash + o.joiningBonus + o.equityAnnual;
  const monthlyInHandPreTax = Math.max(0, (o.base - o.employerPf) / 12);
  const nonCashShare = ctc > 0 ? Math.max(0, 1 - annualCash / ctc) : 0;
  return {
    ctc: Math.round(ctc),
    annualCash: Math.round(annualCash),
    firstYearValue: Math.round(firstYearValue),
    monthlyInHandPreTax: Math.round(monthlyInHandPreTax),
    nonCashShare,
  };
}

/** Index of the best value in each comparison row (ties: first). */
export function bestIndex(values: number[]): number {
  return values.reduce((best, v, i) => (v > values[best]! ? i : best), 0);
}
