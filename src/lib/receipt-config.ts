export type ReceiptConfig = {
  orgName: string;
  orgAddressLines: string[];
  orgPan: string;
  registration12A: string;
  approval80G: string;
  approval80GDin: string;
  approval80GDate: string;
  approval80GValidity: string;
  approval12ADate: string;
  approval12AValidity: string;
};

function envValue(name: string, fallback: string) {
  const value = process.env[name]?.trim();
  return value || fallback;
}

export function getReceiptConfig(): ReceiptConfig {
  return {
    orgName: envValue("HEMT_LEGAL_NAME", "Health and Educational Management Trust"),
    orgAddressLines: envValue(
      "HEMT_ORG_ADDRESS",
      "C-22 Janta Flat, Indraprastha, Loni S.O, Loni Dehat, Ghaziabad, Uttar Pradesh 201102, India",
    ).split("\n"),
    orgPan: envValue("HEMT_PAN", "AACTH3522Q"),
    registration12A: envValue("HEMT_12A_URN", "AACTH3522QE20221"),
    approval80G: envValue("HEMT_80G_URN", "AACTH3522QF20221"),
    approval80GDin: envValue("HEMT_80G_DIN", "AACTH3522QF2022101"),
    approval80GDate: envValue("HEMT_80G_APPROVAL_DATE", "03-08-2022"),
    approval80GValidity: envValue("HEMT_80G_VALIDITY", "From 03-08-2022 to AY 2025-2026"),
    approval12ADate: envValue("HEMT_12A_APPROVAL_DATE", "03-08-2022"),
    approval12AValidity: envValue("HEMT_12A_VALIDITY", "AY 2023-24 to AY 2025-2026"),
  };
}

/** Indian financial year label, e.g. 19 Dec 2026 falls in 2026-27. */
export function financialYearLabel(date: Date) {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function formatIndianAmount(amountPaise: number) {
  const rupees = amountPaise / 100;
  return `INR ${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(value: number): string {
  if (value < 20) return ONES[value];
  return `${TENS[Math.floor(value / 10)]}${value % 10 ? ` ${ONES[value % 10]}` : ""}`;
}

function threeDigits(value: number): string {
  if (value < 100) return twoDigits(value);
  return `${ONES[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${twoDigits(value % 100)}` : ""}`;
}

/** Converts a whole rupee amount to words using the Indian numbering system. */
export function amountInIndianWords(amountPaise: number): string {
  const rupees = Math.floor(amountPaise / 100);
  if (rupees <= 0) return "Zero Rupees Only";
  if (rupees > 999999999) return `${rupees.toLocaleString("en-IN")} Rupees`;

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `${parts.join(" ")} Rupees Only`;
}
