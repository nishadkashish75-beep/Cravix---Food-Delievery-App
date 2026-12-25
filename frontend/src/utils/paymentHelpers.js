export const UPI_APPS = [
  { id: "GPay", label: "Google Pay", badge: "G", color: "bg-blue-600 text-white", hint: "Instant UPI" },
  { id: "PhonePe", label: "PhonePe", badge: "Pe", color: "bg-purple-600 text-white", hint: "Popular" },
  { id: "Paytm", label: "Paytm", badge: "Py", color: "bg-sky-500 text-white", hint: "UPI & Wallet" },
  { id: "BHIM", label: "BHIM UPI", badge: "B", color: "bg-emerald-600 text-white", hint: "NPCI" }
];

export const UPI_SUFFIXES = ["@okhdfcbank", "@okicici", "@ybl", "@paytm", "@oksbi"];

export function detectCardBrand(digits) {
  if (!digits) return "Card";
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return "Mastercard";
  if (/^(60|6521|6522|81|82|508)/.test(digits)) return "RuPay";
  if (/^3[47]/.test(digits)) return "Amex";
  return "Debit/Credit Card";
}

export function passesLuhnCheck(digits) {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function formatCardNumber(value) {
  const digits = value.replace(/\D/g, "").slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

export function formatExpiry(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function validateExpiry(mmYy) {
  const match = /^(\d{2})\/(\d{2})$/.exec(mmYy.trim());
  if (!match) return "Enter card expiry as MM/YY.";
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return "Expiry month must be between 01 and 12.";
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return "This card appears to be expired.";
  }
  return null;
}

export function validateCardInputs({ cardDigits, cardExpiry, cardCvv, cardName }) {
  if (!passesLuhnCheck(cardDigits)) {
    return "Please enter a valid 16-digit Debit or Credit Card number.";
  }
  const expiryErr = validateExpiry(cardExpiry);
  if (expiryErr) return expiryErr;
  const brand = detectCardBrand(cardDigits);
  const expectedCvvLen = brand === "Amex" ? 4 : 3;
  if (!new RegExp(`^\\d{${expectedCvvLen},4}$`).test(cardCvv.trim())) {
    return `Please enter a valid ${expectedCvvLen}-digit CVV.`;
  }
  if (cardName.trim().length < 2) {
    return "Please enter the cardholder name as printed on the card.";
  }
  return null;
}

export function validateUpiId(upiId) {
  return /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId.trim());
}

export async function safeParseJsonResponse(res) {
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith("<")) {
    return { isJson: false, data: null };
  }
  try {
    return { isJson: true, data: JSON.parse(trimmed) };
  } catch {
    return { isJson: false, data: null };
  }
}

export function generateClientHex(len = 16) {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, len);
}

export function createClientSandboxSession(amount) {
  return {
    mode: "client_sandbox",
    keyId: "",
    orderId: `order_rzp_${generateClientHex(16)}`,
    amountPaise: Math.round(amount * 100),
    currency: "INR",
    sessionToken: ""
  };
}

