import { AppError } from './app-error';

// GST state / Union Territory codes. Ordinary domestic goods flows use the
// recipient's state as the presumed place of supply; exceptional supplies,
// services, SEZ and bill-to/ship-to arrangements require separate handling.
const REGIONS: ReadonlyArray<readonly [string, string]> = [
  [
    "Jammu and Kashmir",
    "01"
  ],
  [
    "Himachal Pradesh",
    "02"
  ],
  [
    "Punjab",
    "03"
  ],
  [
    "Chandigarh",
    "04"
  ],
  [
    "Uttarakhand",
    "05"
  ],
  [
    "Haryana",
    "06"
  ],
  [
    "Delhi",
    "07"
  ],
  [
    "Rajasthan",
    "08"
  ],
  [
    "Uttar Pradesh",
    "09"
  ],
  [
    "Bihar",
    "10"
  ],
  [
    "Sikkim",
    "11"
  ],
  [
    "Arunachal Pradesh",
    "12"
  ],
  [
    "Nagaland",
    "13"
  ],
  [
    "Manipur",
    "14"
  ],
  [
    "Mizoram",
    "15"
  ],
  [
    "Tripura",
    "16"
  ],
  [
    "Meghalaya",
    "17"
  ],
  [
    "Assam",
    "18"
  ],
  [
    "West Bengal",
    "19"
  ],
  [
    "Jharkhand",
    "20"
  ],
  [
    "Odisha",
    "21"
  ],
  [
    "Chhattisgarh",
    "22"
  ],
  [
    "Madhya Pradesh",
    "23"
  ],
  [
    "Gujarat",
    "24"
  ],
  [
    "Dadra and Nagar Haveli and Daman and Diu",
    "26"
  ],
  [
    "Maharashtra",
    "27"
  ],
  [
    "Andhra Pradesh",
    "37"
  ],
  [
    "Karnataka",
    "29"
  ],
  [
    "Goa",
    "30"
  ],
  [
    "Lakshadweep",
    "31"
  ],
  [
    "Kerala",
    "32"
  ],
  [
    "Tamil Nadu",
    "33"
  ],
  [
    "Puducherry",
    "34"
  ],
  [
    "Andaman and Nicobar Islands",
    "35"
  ],
  [
    "Telangana",
    "36"
  ],
  [
    "Ladakh",
    "38"
  ]
];
const codes = new Map<string, string>();
for (const [name, code] of REGIONS) {
  codes.set(name.toUpperCase().replace(/[^A-Z0-9]/g, ''), code);
  codes.set(code, code);
}
for (const [alias, code] of Object.entries({
  KL: '32', KA: '29', MH: '27', TN: '33', TS: '36', TG: '36',
  AP: '37', DL: '07', ND: '07', UP: '09', WB: '19',
  ORISSA: '21', PONDICHERRY: '34', UTTARANCHAL: '05',
  JAMMUKASHMIR: '01', 'DADRAANDNAGARHAVELI': '26',
  'DAMANANDDIU': '26',
})) codes.set(alias, code);

export function indianGstStateCode(value: string | null | undefined, field: string): string {
  const key = (value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!key) throw AppError.badRequest(
    `Set the ${field} state in company tax settings or customer details before creating an Indian GST invoice.`,
    'GST_STATE_REQUIRED'
  );
  const code = codes.get(key);
  if (!code) throw AppError.badRequest(
    `Unrecognized ${field} state. Enter a valid Indian state or Union Territory.`,
    'GST_STATE_INVALID'
  );
  return code;
}
