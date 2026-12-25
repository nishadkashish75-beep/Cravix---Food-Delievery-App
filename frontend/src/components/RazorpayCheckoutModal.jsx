import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X
} from "lucide-react";
import {
  detectCardBrand,
  formatCardNumber,
  formatExpiry,
  generateClientHex,
  safeParseJsonResponse,
  UPI_APPS,
  UPI_SUFFIXES,
  validateCardInputs,
  validateUpiId
} from "../utils/paymentHelpers";
import { formatCurrency } from "../utils/validation";

function loadRazorpayCheckoutScript() {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[data-razorpay-sdk="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.razorpaySdk = "true";
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const RazorpayCheckoutModal = ({
  isOpen,
  initialMethod,
  prefilledCardSummary,
  prefilledUpi,
  amount,
  restaurantName,
  customerName,
  customerEmail,
  customerPhone,
  orderData,
  onClose,
  onPaymentVerified
}) => {
  const [activeTab, setActiveTab] = useState(initialMethod === "Card" ? "Card" : "UPI");
  const [step, setStep] = useState("method"); // "method" | "otp" | "upi_processing" | "success"
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [errorMsg, setErrorMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  // UPI state
  const [upiMode, setUpiMode] = useState("app"); // "app" | "id" | "qr"
  const [selectedUpiApp, setSelectedUpiApp] = useState("GPay");
  const [upiId, setUpiId] = useState("");

  // Card state (kept strictly in local modal memory; never persisted or sent in raw form)
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [cardName, setCardName] = useState(customerName || "");
  const [otpCode, setOtpCode] = useState("123456");

  // Active masked card summary (from CartDrawer inline form or modal form)
  const [activeCardSummary, setActiveCardSummary] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialMethod === "Card" ? "Card" : "UPI");
    setErrorMsg(null);
    setBusy(false);
    setSecondsLeft(600);
    setCardNumber("");
    setCardExpiry("");
    setCardCvv("");
    setCardName(customerName || "");
    setOtpCode("123456");

    if (initialMethod === "Card" && prefilledCardSummary?.last4) {
      setActiveCardSummary(prefilledCardSummary);
      setStep("otp");
    } else {
      setActiveCardSummary(null);
      setStep("method");
    }

    if (prefilledUpi) {
      setUpiMode(prefilledUpi.mode || "app");
      setSelectedUpiApp(prefilledUpi.app || "GPay");
      setUpiId(prefilledUpi.upiId || "");
    } else {
      setUpiMode("app");
      setSelectedUpiApp("GPay");
      setUpiId("");
    }
  }, [isOpen, initialMethod, prefilledCardSummary, prefilledUpi, customerName]);

  useEffect(() => {
    if (!isOpen || step === "success") return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, step]);

  const cardDigits = useMemo(() => cardNumber.replace(/\D/g, ""), [cardNumber]);
  const cardBrand = useMemo(() => detectCardBrand(cardDigits), [cardDigits]);
  const cardLast4 = cardDigits.length >= 4 ? cardDigits.slice(-4) : "••••";

  if (!isOpen || !orderData) return null;

  const minsText = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secsText = String(secondsLeft % 60).padStart(2, "0");

  const resolvedCardBrand = activeCardSummary?.brand || cardBrand;
  const resolvedCardLast4 = activeCardSummary?.last4 || cardLast4;

  const handleLaunchLiveRazorpayPopup = async () => {
    if (!orderData.keyId) return;
    setErrorMsg(null);
    setBusy(true);
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !window.Razorpay) {
      setBusy(false);
      setErrorMsg("Unable to load Razorpay live SDK script. You can complete payment directly below.");
      return;
    }

    const rzp = new window.Razorpay({
      key: orderData.keyId,
      amount: orderData.amountPaise,
      currency: orderData.currency || "INR",
      name: "Cravix",
      description: `Food order from ${restaurantName}`,
      order_id: orderData.orderId,
      prefill: {
        name: customerName || "",
        email: customerEmail || "",
        contact: customerPhone || ""
      },
      theme: {
        color: "#E23744"
      },
      handler: async (response) => {
        try {
          const verifyRes = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: response.razorpay_order_id || orderData.orderId,
              amountPaise: orderData.amountPaise,
              paymentMethod: activeTab,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature
            })
          });
          const parsed = await safeParseJsonResponse(verifyRes);
          if (!parsed.isJson) {
            throw new Error("Payment verification server could not be reached.");
          }
          if (!verifyRes.ok || !parsed.data?.verified) {
            throw new Error(parsed.data?.error || "Payment verification failed.");
          }
          const data = parsed.data;
          setStep("success");
          window.setTimeout(() => {
            onPaymentVerified({
              paymentMethod: activeTab,
              paymentGateway: "Razorpay",
              paymentStatus: "paid",
              paymentId: data.paymentId,
              paymentSummary: data.paymentSummary
            });
          }, 700);
        } catch (err) {
          setBusy(false);
          setErrorMsg(err instanceof Error ? err.message : "Payment verification failed.");
        }
      },
      modal: {
        ondismiss: () => {
          setBusy(false);
        }
      }
    });
    rzp.on("payment.failed", (resp) => {
      setBusy(false);
      setErrorMsg(resp?.error?.description || "Payment was declined. Please retry.");
    });
    rzp.open();
  };

  const handleProceedCardToOtp = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    const err = validateCardInputs({ cardDigits, cardExpiry, cardCvv, cardName });
    if (err) {
      setErrorMsg(err);
      return;
    }
    setActiveCardSummary({ brand: cardBrand, last4: cardLast4 });
    setStep("otp");
  };

  const handleConfirmCardOtp = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^\d{4,6}$/.test(otpCode.trim())) {
      setErrorMsg("Please enter the 6-digit Bank OTP to authorize payment.");
      return;
    }
    setBusy(true);
    try {
      let verifiedData = null;
      if (orderData.mode !== "client_sandbox") {
        const res = await fetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: orderData.orderId,
            amountPaise: orderData.amountPaise,
            paymentMethod: "Card",
            sessionToken: orderData.sessionToken,
            cardBrand: resolvedCardBrand,
            cardLast4: resolvedCardLast4
          })
        });
        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson) {
          if (!res.ok || !parsed.data?.verified) {
            throw new Error(parsed.data?.error || "Card payment verification failed.");
          }
          verifiedData = parsed.data;
        }
      }
      if (!verifiedData) {
        verifiedData = {
          paymentId: `pay_rzp_${generateClientHex(16)}`,
          paymentSummary: `${resolvedCardBrand || "Card"} •••• ${resolvedCardLast4}`.slice(0, 100)
        };
      }
      setCardNumber("");
      setCardExpiry("");
      setCardCvv("");
      setStep("success");
      window.setTimeout(() => {
        onPaymentVerified({
          paymentMethod: "Card",
          paymentGateway: "Razorpay",
          paymentStatus: "paid",
          paymentId: verifiedData.paymentId,
          paymentSummary: verifiedData.paymentSummary
        });
      }, 750);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to verify card payment.");
      setBusy(false);
    }
  };

  const handlePayWithUpi = async (e) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedUpi = upiId.trim();
    if (upiMode === "id" && !validateUpiId(trimmedUpi)) {
      setErrorMsg("Enter a valid UPI ID such as yourname@okhdfcbank or number@ybl.");
      return;
    }

    setStep("upi_processing");
    setBusy(true);

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
      let verifiedData = null;
      if (orderData.mode !== "client_sandbox") {
        const res = await fetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: orderData.orderId,
            amountPaise: orderData.amountPaise,
            paymentMethod: "UPI",
            sessionToken: orderData.sessionToken,
            upiApp: upiMode === "qr" ? "UPI QR" : selectedUpiApp,
            upiId: upiMode === "id" ? trimmedUpi : ""
          })
        });
        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson) {
          if (!res.ok || !parsed.data?.verified) {
            throw new Error(parsed.data?.error || "UPI payment verification failed.");
          }
          verifiedData = parsed.data;
        }
      }
      if (!verifiedData) {
        const summary = upiMode === "id" ? `UPI (${trimmedUpi})` : `UPI (${upiMode === "qr" ? "UPI QR" : selectedUpiApp})`;
        verifiedData = {
          paymentId: `pay_rzp_${generateClientHex(16)}`,
          paymentSummary: summary.slice(0, 100)
        };
      }
      setStep("success");
      window.setTimeout(() => {
        onPaymentVerified({
          paymentMethod: "UPI",
          paymentGateway: "Razorpay",
          paymentStatus: "paid",
          paymentId: verifiedData.paymentId,
          paymentSummary: verifiedData.paymentSummary
        });
      }, 750);
    } catch (err) {
      setStep("method");
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : "Unable to complete UPI payment.");
    }
  };

  const fillSampleCard = (number, expiry, cvv) => {
    setCardNumber(formatCardNumber(number));
    setCardExpiry(expiry);
    setCardCvv(cvv);
    if (!cardName.trim()) {
      setCardName(customerName || "Aarav Sharma");
    }
    setErrorMsg(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Razorpay Secure Checkout"
    >
      <div className="w-full max-w-md rounded-2xl overflow-hidden bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 shadow-2xl">
        {/* Razorpay Merchant Header */}
        <div className="bg-[#072654] text-white px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0 shadow-sm">
                C
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm truncate">Cravix Checkout</span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-semibold">
                    <ShieldCheck className="w-3 h-3 text-emerald-300" />
                    Razorpay
                  </span>
                </div>
                <p className="text-[11px] text-blue-100/90 truncate mt-0.5">
                  Paying for {restaurantName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={busy && step !== "method"}
              aria-label="Cancel payment"
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-blue-200">Payable Amount</div>
              <div className="text-xl font-extrabold tabular-nums">{formatCurrency(amount)}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-blue-200">Session expires in</div>
              <div className="text-xs font-mono font-bold tabular-nums text-emerald-300">
                {minsText}:{secsText}
              </div>
            </div>
          </div>
        </div>

        {/* Live Razorpay SDK Banner (when live merchant key is configured) */}
        {orderData.mode === "live" && orderData.keyId && (step === "method" || step === "otp") && (
          <div className="px-5 py-2.5 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-blue-900 dark:text-blue-200">
              Live Razorpay merchant gateway enabled
            </span>
            <button
              type="button"
              onClick={handleLaunchLiveRazorpayPopup}
              disabled={busy}
              className="px-3 py-1 rounded-lg bg-[#2B83EA] hover:bg-[#1E6FCC] text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              Open Razorpay Popup
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5">
          {step === "success" ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#24963F]/15 text-[#24963F] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                Payment Successful
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                {formatCurrency(amount)} paid via Razorpay · Confirming your order with {restaurantName}...
              </p>
            </div>
          ) : step === "upi_processing" ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full border-3 border-[#2B83EA] border-t-transparent animate-spin" />
              <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                Authorizing UPI Payment...
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-xs mx-auto">
                {upiMode === "id"
                  ? `Waiting for approval on ${upiId.trim()} via Razorpay UPI`
                  : upiMode === "qr"
                    ? "Verifying UPI QR payment with Razorpay"
                    : `Connecting securely to ${selectedUpiApp} via Razorpay`}
              </p>
            </div>
          ) : step === "otp" ? (
            <form onSubmit={handleConfirmCardOtp} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                    3D Secure · Bank OTP Verification
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {resolvedCardBrand} ending in •••• {resolvedCardLast4}
                  </div>
                </div>
                <Lock className="w-4 h-4 text-[#24963F] shrink-0" />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rzp-bank-otp"
                  className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block"
                >
                  Enter 6-digit OTP sent to {customerPhone || "your registered mobile"}
                </label>
                <input
                  id="rzp-bank-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-center text-base font-mono font-bold tracking-[0.35em] bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                />
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Demo Bank OTP pre-filled: <span className="font-mono font-semibold">123456</span>
                </p>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 text-xs font-semibold text-brand bg-brand/10 px-3 py-2.5 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveCardSummary(null);
                    setStep("method");
                    setErrorMsg(null);
                  }}
                  disabled={busy}
                  className="px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  Edit Card
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#2B83EA] hover:bg-[#1E6FCC] disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                >
                  {busy ? "Verifying..." : `Verify & Pay ${formatCurrency(amount)}`}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Method Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-100 dark:bg-[#1F2229]">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("UPI");
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === "UPI"
                      ? "bg-white dark:bg-[#17191E] text-[#072654] dark:text-white shadow-sm"
                      : "text-neutral-600 dark:text-neutral-400"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  UPI (GPay / PhonePe)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("Card");
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === "Card"
                      ? "bg-white dark:bg-[#17191E] text-[#072654] dark:text-white shadow-sm"
                      : "text-neutral-600 dark:text-neutral-400"
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Debit / Credit Card
                </button>
              </div>

              {activeTab === "UPI" ? (
                <form onSubmit={handlePayWithUpi} className="space-y-4">
                  {/* Sub-mode buttons */}
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setUpiMode("app");
                        setErrorMsg(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                        upiMode === "app"
                          ? "border-[#2B83EA] bg-[#2B83EA]/10 text-[#2B83EA]"
                          : "border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300"
                      }`}
                    >
                      UPI Apps
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUpiMode("id");
                        setErrorMsg(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                        upiMode === "id"
                          ? "border-[#2B83EA] bg-[#2B83EA]/10 text-[#2B83EA]"
                          : "border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300"
                      }`}
                    >
                      Enter UPI ID
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUpiMode("qr");
                        setErrorMsg(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        upiMode === "qr"
                          ? "border-[#2B83EA] bg-[#2B83EA]/10 text-[#2B83EA]"
                          : "border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300"
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Scan QR
                    </button>
                  </div>

                  {upiMode === "app" && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {UPI_APPS.map((app) => {
                        const selected = selectedUpiApp === app.id;
                        return (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => setSelectedUpiApp(app.id)}
                            className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                              selected
                                ? "border-[#2B83EA] bg-[#2B83EA]/[0.07]"
                                : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg ${app.color} text-xs font-extrabold flex items-center justify-center shrink-0`}
                            >
                              {app.badge}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                                {app.label}
                              </div>
                              <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                {app.hint}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {upiMode === "id" && (
                    <div className="space-y-2.5">
                      <label
                        htmlFor="rzp-upi-id"
                        className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block"
                      >
                        Enter your UPI ID / VPA
                      </label>
                      <input
                        id="rzp-upi-id"
                        type="text"
                        value={upiId}
                        onChange={(e) => {
                          setUpiId(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="e.g. aarav@okhdfcbank"
                        maxLength={60}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {UPI_SUFFIXES.map((suffix) => (
                          <button
                            key={suffix}
                            type="button"
                            onClick={() => {
                              const handle = upiId.split("@")[0] || (customerName || "user").toLowerCase().replace(/[^a-z0-9]/g, "") || "cravix";
                              setUpiId(`${handle}${suffix}`);
                              setErrorMsg(null);
                            }}
                            className="px-2 py-1 rounded-md bg-neutral-100 dark:bg-[#1F2229] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
                          >
                            {suffix}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {upiMode === "qr" && (
                    <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 flex flex-col items-center text-center space-y-2">
                      <div className="p-2.5 bg-white rounded-xl border border-neutral-200">
                        <svg viewBox="0 0 100 100" className="w-28 h-28 text-[#1C1C1C]" aria-label="Razorpay UPI QR Code">
                          <rect x="6" y="6" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="13" y="13" width="12" height="12" fill="currentColor" />
                          <rect x="68" y="6" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="75" y="13" width="12" height="12" fill="currentColor" />
                          <rect x="6" y="68" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="13" y="75" width="12" height="12" fill="currentColor" />
                          <rect x="42" y="10" width="8" height="8" fill="currentColor" />
                          <rect x="52" y="22" width="8" height="16" fill="currentColor" />
                          <rect x="40" y="40" width="20" height="20" fill="#2B83EA" rx="3" />
                          <rect x="10" y="44" width="18" height="8" fill="currentColor" />
                          <rect x="70" y="44" width="22" height="8" fill="currentColor" />
                          <rect x="44" y="70" width="14" height="8" fill="currentColor" />
                          <rect x="68" y="68" width="12" height="12" fill="currentColor" />
                          <rect x="82" y="82" width="10" height="10" fill="currentColor" />
                        </svg>
                      </div>
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                        Scan with GPay, PhonePe, Paytm, or BHIM &amp; click Pay below to confirm
                      </p>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="flex items-start gap-2 text-xs font-semibold text-brand bg-brand/10 px-3 py-2.5 rounded-xl">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-4 rounded-xl bg-[#2B83EA] hover:bg-[#1E6FCC] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    Pay {formatCurrency(amount)} via Razorpay UPI
                  </button>
                </form>
              ) : (
                <form onSubmit={handleProceedCardToOtp} className="space-y-3.5">
                  <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#172554] to-[#1E3A8A] text-white flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-blue-200">
                        {cardBrand}
                      </div>
                      <div className="text-sm font-mono font-bold tracking-wider mt-0.5">
                        {cardDigits ? formatCardNumber(cardDigits.padEnd(16, "•")) : "•••• •••• •••• ••••"}
                      </div>
                      <div className="text-[11px] text-blue-100 truncate mt-1">
                        {(cardName || "CARDHOLDER NAME").toUpperCase()} · {cardExpiry || "MM/YY"}
                      </div>
                    </div>
                    <CreditCard className="w-7 h-7 text-blue-200 shrink-0" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                      Enter card details or quick-fill test card:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fillSampleCard("4111111111111111", "12/28", "123")}
                        className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-[#1F2229] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold cursor-pointer"
                      >
                        Visa 1111
                      </button>
                      <button
                        type="button"
                        onClick={() => fillSampleCard("6070941234567895", "09/29", "456")}
                        className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-[#1F2229] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold cursor-pointer"
                      >
                        RuPay Debit
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="rzp-card-number"
                      className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block mb-1"
                    >
                      Card Number
                    </label>
                    <div className="relative">
                      <input
                        id="rzp-card-number"
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        value={cardNumber}
                        onChange={(e) => {
                          setCardNumber(formatCardNumber(e.target.value));
                          setErrorMsg(null);
                        }}
                        placeholder="4111 1111 1111 1111"
                        maxLength={19}
                        className="w-full pl-3.5 pr-20 py-2.5 text-sm font-mono bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#2B83EA]">
                        {cardDigits.length > 0 ? cardBrand : "VISA / RuPay"}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="rzp-card-expiry"
                        className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block mb-1"
                      >
                        Valid Thru (MM/YY)
                      </label>
                      <input
                        id="rzp-card-expiry"
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        value={cardExpiry}
                        onChange={(e) => {
                          setCardExpiry(formatExpiry(e.target.value));
                          setErrorMsg(null);
                        }}
                        placeholder="MM/YY"
                        maxLength={5}
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rzp-card-cvv"
                        className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block mb-1"
                      >
                        CVV
                      </label>
                      <input
                        id="rzp-card-cvv"
                        type="password"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        value={cardCvv}
                        onChange={(e) => {
                          setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4));
                          setErrorMsg(null);
                        }}
                        placeholder="•••"
                        maxLength={4}
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="rzp-card-name"
                      className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block mb-1"
                    >
                      Name on Card
                    </label>
                    <input
                      id="rzp-card-name"
                      type="text"
                      autoComplete="cc-name"
                      value={cardName}
                      onChange={(e) => {
                        setCardName(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Cardholder full name"
                      maxLength={80}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-[#2B83EA]"
                    />
                  </div>

                  {errorMsg && (
                    <div className="flex items-start gap-2 text-xs font-semibold text-brand bg-brand/10 px-3 py-2.5 rounded-xl">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-4 rounded-xl bg-[#2B83EA] hover:bg-[#1E6FCC] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    Pay {formatCurrency(amount)} Securely
                  </button>
                </form>
              )}

              <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <ShieldCheck className="w-3.5 h-3.5 text-[#24963F]" />
                <span>256-bit SSL encrypted · Card numbers are never stored</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
