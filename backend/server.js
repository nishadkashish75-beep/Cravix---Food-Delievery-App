import dotenv from "dotenv";
import express from "express";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  calculatePaymentSplit,
  DEFAULT_COMMISSION_CONFIG,
  normalizeCommissionConfig
} from "../frontend/src/utils/paymentSplit.js";
import { getSeedMenuForRestaurant, SEED_CATALOG } from "../frontend/src/data/seedCatalog.js";
import { validateOrderCustomizations } from "../frontend/src/utils/customizationHelpers.js";
import {
  bulkSyncSnapshotToMongo,
  closeMongoConnection,
  getMongoConnection,
  getMongoDashboardSummary,
  MONGO_COLLECTIONS,
  queryMongoAssignmentLogs,
  queryMongoOrders,
  syncEntityToMongo,
  testMongoConnection
} from "./db/mongodb.js";
import {
  dbChangeBus,
  emitDbChange,
  ensureCatalogSeededInMongo,
  executeWriteOperations,
  getSingleDocument,
  queryCollectionDocuments,
  resolveCollectionPath,
  sanitizeDocForClient
} from "./db/mongoPrimary.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
dotenv.config({ path: path.resolve(ROOT_DIR, ".env") });

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(ROOT_DIR, "firebase-applet-config.json"), "utf8")
);
const BOOTSTRAPPED_ADMIN_EMAIL = "capstone0735@gmail.com";
const GOOGLE_SECURETOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedCerts = null;
let cachedCertsExpiresAt = 0;

async function getFirebasePublicCerts() {
  if (cachedCerts && Date.now() < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!res.ok) {
    throw new Error("Unable to fetch Firebase verification certificates.");
  }
  const maxAgeMatch = (res.headers.get("cache-control") || "").match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 300_000;
  cachedCerts = await res.json();
  cachedCertsExpiresAt = Date.now() + Math.max(60_000, ttlMs);
  return cachedCerts;
}

function decodeBase64UrlJson(segment) {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
  return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
}

async function verifyFirebaseAuthToken(req) {
  const authHeader = String(req.headers.authorization || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }
  const idToken = match[1].trim();
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== firebaseConfig.projectId ||
      payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}` ||
      !payload.sub ||
      typeof payload.exp !== "number" ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    let signatureVerified = false;
    try {
      let certs = await getFirebasePublicCerts();
      if (header.kid && !certs[header.kid]) {
        cachedCerts = null;
        cachedCertsExpiresAt = 0;
        certs = await getFirebasePublicCerts();
      }
      const pem = header.kid ? certs[header.kid] : null;
      if (pem) {
        const verifier = crypto.createVerify("RSA-SHA256");
        verifier.update(`${parts[0]}.${parts[1]}`);
        const sigBuf = Buffer.from(
          parts[2].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parts[2].length / 4) * 4, "="),
          "base64"
        );
        signatureVerified = verifier.verify(pem, sigBuf);
      }
    } catch {
    }

    if (!signatureVerified) {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken })
        }
      );
      if (lookupRes.ok) {
        const lookupData = await lookupRes.json();
        const userEntry = lookupData?.users?.[0];
        if (userEntry && userEntry.localId === payload.sub) {
          signatureVerified = true;
        }
      }
    }

    if (!signatureVerified) {
      return null;
    }

    return {
      uid: String(payload.sub),
      email: typeof payload.email === "string" ? payload.email : "",
      emailVerified: Boolean(payload.email_verified),
      idToken
    };
  } catch {
    return null;
  }
}

async function fetchMongoDocByPath(docPath) {
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    return null;
  }
  const resolved = resolveCollectionPath(docPath, { expectDoc: true });
  const raw = await conn.db.collection(resolved.mongoCollection).findOne({
    ...resolved.parentScope,
    $or: [{ _docId: resolved.docId }, { [resolved.idField]: resolved.docId }]
  });
  if (!raw) return null;
  return sanitizeDocForClient(raw, resolved)?.data || null;
}

async function verifyAdminCaller(authUser) {
  if (!authUser) return false;
  if (
    authUser.emailVerified &&
    String(authUser.email || "").trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  try {
    const claim = await fetchMongoDocByPath("system/adminClaim");
    if (claim?.adminUid && claim.adminUid === authUser.uid) {
      return true;
    }
  } catch {
  }
  try {
    const adminRec = await fetchMongoDocByPath(`admins/${authUser.uid}`);
    if (adminRec) {
      return true;
    }
  } catch {
  }
  try {
    const userDoc = await fetchMongoDocByPath(`users/${authUser.uid}`);
    if (userDoc?.accountRole === "admin") {
      return true;
    }
  } catch {
  }
  return false;
}

async function verifyApprovedPartner(authUser, expectedRole) {
  if (!authUser) return false;
  try {
    const userDoc = await fetchMongoDocByPath(`users/${authUser.uid}`);
    if (!userDoc) return false;
    if (userDoc.accountStatus === "suspended") return false;
    return (
      userDoc.accountRole === expectedRole &&
      userDoc.partnerApprovalStatus === "approved"
    );
  } catch {
    return false;
  }
}

async function isCallerNotSuspended(authUser) {
  if (!authUser) return false;
  try {
    const userDoc = await fetchMongoDocByPath(`users/${authUser.uid}`);
    if (userDoc && userDoc.accountStatus === "suspended") {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

function generateStrongTemporaryPassword(length = 14) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*!?";
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)]
  ];
  while (chars.length < Math.max(12, length)) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function sanitizeCsvCell(val) {
  let str = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

let activeCommissionConfig = {
  ...DEFAULT_COMMISSION_CONFIG,
  updatedAt: new Date().toISOString()
};
const SANDBOX_PAYMENT_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(32).toString("hex");
function signOrderSession(orderId, amountPaise, currency = "INR") {
  return crypto.createHmac("sha256", SANDBOX_PAYMENT_SECRET).update(`${orderId}|${amountPaise}|${currency}`).digest("hex");
}
function timingSafeEqualHex(expectedHex, providedHex) {
  if (typeof expectedHex !== "string" || typeof providedHex !== "string") return false;
  if (expectedHex.length !== providedHex.length || expectedHex.length === 0) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedHex, "utf8"), Buffer.from(providedHex, "utf8"));
}
function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured. Please verify Settings > Secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function extractMapsGrounding(response) {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seenUris = /* @__PURE__ */ new Set();
  const places = [];
  for (const rawChunk of chunks) {
    const mapsData = rawChunk.maps;
    if (!mapsData?.uri || seenUris.has(mapsData.uri)) continue;
    seenUris.add(mapsData.uri);
    const snippetsRaw = mapsData.placeAnswerSources?.reviewSnippets || [];
    const reviewSnippets = [];
    for (const s of snippetsRaw) {
      const snippetText = (s.content || s.text || "").trim();
      if (!snippetText) continue;
      reviewSnippets.push({
        text: snippetText.slice(0, 280),
        author: s.authorAttribution?.displayName || void 0,
        uri: s.googleMapsUri || void 0
      });
      if (reviewSnippets.length >= 2) break;
    }
    places.push({
      title: (mapsData.title || "Google Maps Place").slice(0, 120),
      uri: mapsData.uri,
      placeId: mapsData.placeId || void 0,
      reviewSnippets: reviewSnippets.length > 0 ? reviewSnippets : void 0
    });
    if (places.length >= 8) break;
  }
  return places;
}
function resolveErrorResponse(err) {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusMatch = rawMessage.match(/\b(400|403|404|429|500|503)\b/);
  const parsedStatus = statusMatch ? Number(statusMatch[1]) : 500;
  if (rawMessage.includes("API_KEY_INVALID") || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: parsedStatus === 500 ? 403 : parsedStatus,
      message: "Gemini API key permission denied or invalid. Please verify the key in Settings > Secrets."
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || parsedStatus === 429) {
    return {
      status: 429,
      message: "Gemini API rate or quota limit reached. Please retry in a moment."
    };
  }
  if (rawMessage.includes("NOT_FOUND") || parsedStatus === 404) {
    return {
      status: 404,
      message: "Requested Gemini model endpoint was not found."
    };
  }
  return {
    status: parsedStatus,
    message: rawMessage || "Failed to generate AI response."
  };
}
function resolvePort() {
  const portArgIdx = process.argv.findIndex(
    (arg) => arg === "--port" || arg.startsWith("--port=")
  );
  if (portArgIdx !== -1) {
    const arg = process.argv[portArgIdx];
    const raw = arg.includes("=") ? arg.split("=")[1] : process.argv[portArgIdx + 1];
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort !== 8080) {
      return envPort;
    }
    return 3e3;
  }
  return Number(process.env.PORT) || 3e3;
}
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  void getMongoConnection().then((conn) => {
    if (conn.connected) {
      console.log(`Cravix MongoDB connected cleanly (database: ${conn.dbName}).`);
    }
  }).catch(() => {
  });
  app.get("/api/config/maps", (_req, res) => {
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "";
    res.json({ apiKey });
  });
  app.get("/api/db/health", async (_req, res) => {
    try {
      const conn = await getMongoConnection();
      if (conn.connected && conn.db) {
        await ensureCatalogSeededInMongo(conn.db);
      }
      res.status(conn.connected ? 200 : 503).json({
        ok: conn.connected,
        configured: conn.configured,
        dbName: conn.dbName,
        error: conn.connected ? "" : conn.error
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : "MongoDB health check failed."
      });
    }
  });
  app.get("/api/db/stream", async (req, res) => {
    const authUser = await verifyFirebaseAuthToken(req);
    const isAuthenticated = Boolean(authUser?.uid);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    res.write(`event: ready\ndata: ${JSON.stringify({ authenticated: isAuthenticated, ts: Date.now() })}\n\n`);
    const PUBLIC_COLLECTIONS = new Set(["restaurants", "menuItems", "reviews"]);
    const onChange = (ev) => {
      if (!isAuthenticated && !PUBLIC_COLLECTIONS.has(ev.collectionKey)) {
        return;
      }
      try {
        res.write(`event: change\ndata: ${JSON.stringify({
          collectionKey: ev.collectionKey,
          docId: ev.docId,
          path: ev.path,
          op: ev.op,
          ts: ev.ts
        })}\n\n`);
      } catch {
      }
    };
    dbChangeBus.on("change", onChange);
    const pingTimer = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
      }
    }, 25000);
    req.on("close", () => {
      clearInterval(pingTimer);
      dbChangeBus.off("change", onChange);
    });
  });
  app.post("/api/db/doc/get", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const docPath = String(req.body?.path || "").trim();
      const result = await getSingleDocument({ path: docPath, authUser });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to read document." });
    }
  });
  app.post("/api/db/query", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const result = await queryCollectionDocuments({
        path: String(req.body?.path || "").trim(),
        filters: Array.isArray(req.body?.filters) ? req.body.filters : [],
        orderBys: Array.isArray(req.body?.orderBys) ? req.body.orderBys : [],
        limitCount: req.body?.limitCount,
        authUser
      });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to query collection." });
    }
  });
  app.post("/api/db/doc/set", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const result = await executeWriteOperations({
        operations: [{
          op: "set",
          path: String(req.body?.path || "").trim(),
          data: req.body?.data || {},
          merge: Boolean(req.body?.merge)
        }],
        authUser
      });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to write document." });
    }
  });
  app.post("/api/db/doc/update", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const result = await executeWriteOperations({
        operations: [{
          op: "update",
          path: String(req.body?.path || "").trim(),
          data: req.body?.data || {}
        }],
        authUser
      });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to update document." });
    }
  });
  app.post("/api/db/doc/delete", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const result = await executeWriteOperations({
        operations: [{
          op: "delete",
          path: String(req.body?.path || "").trim()
        }],
        authUser
      });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to delete document." });
    }
  });
  app.post("/api/db/batch", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      const result = await executeWriteOperations({
        operations: Array.isArray(req.body?.operations) ? req.body.operations : [],
        preconditions: Array.isArray(req.body?.preconditions) ? req.body.preconditions : [],
        authUser
      });
      res.json(result);
    } catch (err) {
      const status = err?.statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Failed to commit batch write." });
    }
  });
  app.post("/api/orders/validate-customizations", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to validate menu customizations." });
        return;
      }
      const body = req.body || {};
      const restaurantId = String(body.restaurantId || "").trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(restaurantId)) {
        res.status(400).json({ error: "Valid restaurantId is required.", code: "INVALID_RESTAURANT" });
        return;
      }
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0 || items.length > 20) {
        res.status(400).json({ error: "Cart must contain between 1 and 20 line items.", code: "INVALID_CART_COUNT" });
        return;
      }
      let restaurantDoc = null;
      try {
        restaurantDoc = await fetchMongoDocByPath(`restaurants/${restaurantId}`);
      } catch {
      }
      const seedEntry = SEED_CATALOG.find((b) => b.restaurant.id === restaurantId);
      const regionHint = String(
        body.city || restaurantDoc?.city || seedEntry?.restaurant?.city || "Local"
      );
      const seedItems = getSeedMenuForRestaurant(restaurantId, regionHint);
      const authoritativeItemsMap = new Map(seedItems.map((dish) => [dish.id, dish]));
      const uniqueItemIds = Array.from(
        new Set(
          items
            .map((entry) => String(entry?.itemId || entry?.id || "").trim())
            .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
        )
      );
      await Promise.all(
        uniqueItemIds.map(async (itemId) => {
          try {
            const mongoDish = await fetchMongoDocByPath(`restaurants/${restaurantId}/menuItems/${itemId}`);
            if (mongoDish) {
              authoritativeItemsMap.set(itemId, { id: itemId, ...mongoDish });
            }
          } catch {
          }
        })
      );
      const validation = validateOrderCustomizations({
        items,
        authoritativeItemsMap
      });
      if (!validation.valid) {
        res.status(400).json({
          valid: false,
          code: validation.code,
          error: validation.error
        });
        return;
      }
      res.json({
        valid: true,
        restaurantId,
        verifiedItems: validation.verifiedItems,
        subtotal: validation.subtotal,
        validatedAt: new Date().toISOString()
      });
    } catch (err) {
      console.error("Customization validation error:", err);
      res.status(500).json({ error: "Failed to validate dish customization pricing." });
    }
  });
  app.get("/api/payments/razorpay/config", (_req, res) => {
    const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    const liveSdkEnabled = Boolean(keyId.startsWith("rzp_") && keySecret && !keySecret.startsWith("MY_"));
    res.json({
      liveSdkEnabled,
      keyId: liveSdkEnabled ? keyId : ""
    });
  });
  app.post("/api/payments/razorpay/create-order", async (req, res) => {
    try {
      const body = req.body || {};
      const amount = Number(body.amount);
      const paymentMethod = body.paymentMethod === "Card" ? "Card" : body.paymentMethod === "UPI" ? "UPI" : null;
      if (!Number.isFinite(amount) || amount < 1 || amount > 5e5) {
        res.status(400).json({ error: "Valid order amount between ₹1 and ₹5,00,000 is required." });
        return;
      }
      if (!paymentMethod) {
        res.status(400).json({ error: "Razorpay checkout is only used for UPI or Card payments." });
        return;
      }
      const amountPaise = Math.round(amount * 100);
      const receipt = String(body.receipt || `rcpt_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || `rcpt_${Date.now()}`;
      const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
      const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
      const hasValidLiveKeys = Boolean(keyId.startsWith("rzp_") && keySecret && !keySecret.startsWith("MY_"));
      if (hasValidLiveKeys) {
        try {
          const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
          const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: {
              Authorization: authHeader,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              amount: amountPaise,
              currency: "INR",
              receipt,
              notes: {
                merchant: "Cravix",
                preferredMethod: paymentMethod
              }
            })
          });
          if (rzpRes.ok) {
            const rzpOrder = await rzpRes.json();
            const sessionToken = signOrderSession(rzpOrder.id, amountPaise, "INR");
            res.json({
              mode: "live",
              keyId,
              orderId: rzpOrder.id,
              amountPaise,
              currency: "INR",
              sessionToken
            });
            return;
          }
          console.warn("Live Razorpay order API returned non-OK status:", rzpRes.status, "— falling back to sandbox checkout.");
        } catch (liveErr) {
          console.warn("Live Razorpay order API unreachable, falling back to sandbox checkout:", liveErr?.message || liveErr);
        }
      }
      const orderId = `order_rzp_${crypto.randomBytes(8).toString("hex")}`;
      const sessionToken = signOrderSession(orderId, amountPaise, "INR");
      res.json({
        mode: "sandbox",
        keyId: "",
        orderId,
        amountPaise,
        currency: "INR",
        sessionToken
      });
    } catch (err) {
      console.error("Razorpay create-order error:", err);
      res.status(500).json({ error: "Failed to create Razorpay payment order." });
    }
  });
  app.post("/api/payments/razorpay/verify", (req, res) => {
    try {
      const body = req.body || {};
      const orderId = String(body.orderId || "").trim().slice(0, 80);
      const amountPaise = Number(body.amountPaise);
      const paymentMethod = body.paymentMethod === "Card" ? "Card" : body.paymentMethod === "UPI" ? "UPI" : null;
      const razorpayPaymentId = String(body.razorpayPaymentId || "").trim().slice(0, 80);
      const razorpaySignature = String(body.razorpaySignature || "").trim().slice(0, 128);
      const sessionToken = String(body.sessionToken || "").trim().slice(0, 128);
      if (!orderId || !paymentMethod || !Number.isInteger(amountPaise) || amountPaise < 100) {
        res.status(400).json({ error: "Invalid payment verification payload." });
        return;
      }
      const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
      if (razorpayPaymentId && razorpaySignature && keySecret) {
        const expectedSig = crypto.createHmac("sha256", keySecret).update(`${orderId}|${razorpayPaymentId}`).digest("hex");
        if (!timingSafeEqualHex(expectedSig, razorpaySignature)) {
          res.status(400).json({ error: "Razorpay payment signature verification failed." });
          return;
        }
        res.json({
          verified: true,
          paymentGateway: "Razorpay",
          paymentStatus: "paid",
          paymentId: razorpayPaymentId,
          paymentOrderId: orderId,
          paymentSummary: paymentMethod === "Card" ? "Card via Razorpay" : "UPI via Razorpay"
        });
        return;
      }
      const expectedSession = signOrderSession(orderId, amountPaise, "INR");
      if (!timingSafeEqualHex(expectedSession, sessionToken)) {
        res.status(400).json({ error: "Payment session expired or could not be verified. Please retry." });
        return;
      }
      let paymentSummary = paymentMethod === "Card" ? "Card via Razorpay" : "UPI via Razorpay";
      if (paymentMethod === "Card") {
        const brand = String(body.cardBrand || "Debit/Credit Card").replace(/[^a-zA-Z0-9 /_-]/g, "").trim().slice(0, 30);
        const last4 = String(body.cardLast4 || "").trim();
        if (!/^\d{4}$/.test(last4)) {
          res.status(400).json({ error: "Valid masked card summary is required." });
          return;
        }
        paymentSummary = `${brand || "Card"} •••• ${last4}`.slice(0, 100);
      } else {
        const upiApp = String(body.upiApp || "").replace(/[^a-zA-Z0-9 ._-]/g, "").trim().slice(0, 30);
        const upiId = String(body.upiId || "").trim().slice(0, 60);
        if (upiId) {
          if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId)) {
            res.status(400).json({ error: "Please enter a valid UPI ID (example: name@okhdfcbank)." });
            return;
          }
          paymentSummary = `UPI (${upiId})`.slice(0, 100);
        } else if (upiApp) {
          paymentSummary = `UPI (${upiApp})`.slice(0, 100);
        }
      }
      const generatedPaymentId = `pay_rzp_${crypto.randomBytes(8).toString("hex")}`;
      res.json({
        verified: true,
        paymentGateway: "Razorpay",
        paymentStatus: "paid",
        paymentId: generatedPaymentId,
        paymentOrderId: orderId,
        paymentSummary
      });
    } catch (err) {
      console.error("Razorpay verify error:", err);
      res.status(500).json({ error: "Unable to verify payment." });
    }
  });
  app.get("/api/payments/commission-config", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (authUser) {
        try {
          const mongoCfg = await fetchMongoDocByPath("system/commissionConfig");
          if (mongoCfg) {
            activeCommissionConfig = {
              ...normalizeCommissionConfig(mongoCfg),
              updatedAt: mongoCfg.updatedAt || activeCommissionConfig.updatedAt
            };
          }
        } catch {
        }
      }
      res.json({ config: activeCommissionConfig });
    } catch (err) {
      console.error("Commission config get error:", err);
      res.status(500).json({ error: "Failed to load commission configuration." });
    }
  });
  app.post("/api/payments/commission-config", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to update commission settings." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can modify platform commission rules." });
        return;
      }
      const normalized = normalizeCommissionConfig(req.body || {});
      activeCommissionConfig = {
        ...normalized,
        updatedByUid: authUser.uid,
        updatedAt: new Date().toISOString()
      };
      res.json({ config: activeCommissionConfig });
    } catch (err) {
      console.error("Commission config update error:", err);
      res.status(500).json({ error: "Failed to update commission configuration." });
    }
  });
  app.post("/api/payments/distribute", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required for payment distribution." });
        return;
      }
      const body = req.body || {};
      const orderId = String(body.orderId || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
        res.status(400).json({ error: "Valid orderId is required for payment distribution." });
        return;
      }
      const paymentId = String(body.paymentId || "").trim().slice(0, 80);
      try {
        const existingDist = await fetchMongoDocByPath(`paymentDistributions/${orderId}`);
        if (existingDist) {
          res.status(409).json({
            error: "Duplicate payout blocked: payment distribution already exists in MongoDB.",
            code: "DUPLICATE_PAYOUT",
            alreadyDistributed: true,
            distribution: existingDist
          });
          return;
        }
      } catch (lookupErr) {
        console.warn("MongoDB paymentDistribution lookup warning:", lookupErr instanceof Error ? lookupErr.message : lookupErr);
      }
      let authoritativeOrder = null;
      try {
        authoritativeOrder = await fetchMongoDocByPath(`orders/${orderId}`);
      } catch (ordLookupErr) {
        console.warn("MongoDB order lookup warning:", ordLookupErr instanceof Error ? ordLookupErr.message : ordLookupErr);
      }
      let isAssignedRiderForDist = false;
      let isAdminForDist = false;
      if (authoritativeOrder) {
        const isOrderCustomer = authoritativeOrder.userId === authUser.uid;
        const isRiderCandidate = Boolean(authoritativeOrder.riderUid && authoritativeOrder.riderUid === authUser.uid);
        isAssignedRiderForDist = isRiderCandidate && (await verifyApprovedPartner(authUser, "delivery_partner"));
        isAdminForDist = !isOrderCustomer && !isAssignedRiderForDist ? await verifyAdminCaller(authUser) : false;
        if (!isOrderCustomer && !isAssignedRiderForDist && !isAdminForDist) {
          res.status(403).json({ error: "You are not authorized to distribute payment for this order." });
          return;
        }
        if (authoritativeOrder.status === "cancelled") {
          res.status(400).json({ error: "Cancelled orders cannot be distributed for payout." });
          return;
        }
      } else {
        const requestedCustomerUid = String(body.customerUid || "").trim();
        if (requestedCustomerUid && requestedCustomerUid !== authUser.uid) {
          isAdminForDist = await verifyAdminCaller(authUser);
          if (!isAdminForDist) {
            res.status(403).json({ error: "Customer UID mismatch on payment distribution request." });
            return;
          }
        }
      }
      let effectiveConfig = activeCommissionConfig;
      try {
        const mongoCfg = await fetchMongoDocByPath("system/commissionConfig");
        if (mongoCfg) {
          effectiveConfig = {
            ...normalizeCommissionConfig(mongoCfg),
            updatedAt: mongoCfg.updatedAt || activeCommissionConfig.updatedAt
          };
          activeCommissionConfig = effectiveConfig;
        }
      } catch {
      }
      const paymentMethod = authoritativeOrder?.paymentMethod || (
        body.paymentMethod === "Card"
          ? "Card"
          : body.paymentMethod === "Cash on Delivery"
            ? "Cash on Delivery"
            : "UPI"
      );
      const paymentStatus = paymentMethod === "Cash on Delivery" ? "cod_collected" : "paid";
      const codCompletingDelivery = Boolean(body.markDelivered) && (
        isAdminForDist ||
        ((authoritativeOrder?.status === "picked_up" || authoritativeOrder?.status === "out_for_delivery") && isAssignedRiderForDist)
      );
      if (paymentMethod === "Cash on Delivery" && authoritativeOrder && authoritativeOrder.status !== "delivered" && !codCompletingDelivery) {
        res.status(400).json({
          error: "Cash on Delivery orders can only be distributed once delivered and cash is collected."
        });
        return;
      }
      const subtotal = Number(authoritativeOrder?.subtotal ?? body.subtotal ?? 0);
      const discount = Number(authoritativeOrder?.discount ?? body.discount ?? 0);
      const deliveryFee = Number(authoritativeOrder?.deliveryFee ?? body.deliveryFee ?? 0);
      const taxes = Number(authoritativeOrder?.taxes ?? body.taxes ?? 0);
      const totalAmount = Number(authoritativeOrder?.totalAmount ?? body.totalAmount ?? 0);
      if (!Number.isFinite(totalAmount) || totalAmount < 1 || totalAmount > 500000) {
        res.status(400).json({ error: "Valid order total amount is required for payment split." });
        return;
      }
      const restaurantId = String(authoritativeOrder?.restaurantId || body.restaurantId || "").trim().slice(0, 128);
      const restaurantOwnerId = String(authoritativeOrder?.restaurantOwnerId || body.restaurantOwnerId || "platform_catalog").trim().slice(0, 128) || "platform_catalog";
      const restaurantName = String(authoritativeOrder?.restaurantName || body.restaurantName || "Cravix Kitchen").trim().slice(0, 100) || "Cravix Kitchen";
      const customerUid = String(authoritativeOrder?.userId || body.customerUid || authUser.uid).trim().slice(0, 128);
      const riderUid = String(authoritativeOrder?.riderUid || body.riderUid || "").trim().slice(0, 128);
      const riderName = String(authoritativeOrder?.riderName || body.riderName || "Assigned Rider").trim().slice(0, 80);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(restaurantId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(customerUid)) {
        res.status(400).json({ error: "Valid restaurantId and customerUid are required." });
        return;
      }
      let restaurantCommissionOverridePct = null;
      if (/^[a-zA-Z0-9_-]{1,128}$/.test(restaurantId)) {
        try {
          const mongoRest = await fetchMongoDocByPath(`restaurants/${restaurantId}`);
          if (mongoRest && typeof mongoRest.commissionPct === "number" && Number.isFinite(mongoRest.commissionPct)) {
            restaurantCommissionOverridePct = mongoRest.commissionPct;
          }
        } catch {
        }
      }
      const split = calculatePaymentSplit({
        subtotal,
        discount,
        deliveryFee,
        taxes,
        totalAmount,
        commissionConfig: effectiveConfig,
        restaurantCommissionOverridePct
      });
      const resolvedPaymentId = (
        authoritativeOrder?.paymentId ||
        paymentId ||
        (paymentMethod === "Cash on Delivery" ? `cod_${orderId}` : `pay_${orderId}`)
      ).slice(0, 80);
      const splitSignature = crypto
        .createHmac("sha256", SANDBOX_PAYMENT_SECRET)
        .update(`${orderId}|${resolvedPaymentId}|${split.totalOrderAmount}|${split.restaurantAmount}|${split.deliveryPartnerAmount}|${split.adminAmount}`)
        .digest("hex");
      const autoSettle = Boolean(effectiveConfig.autoSettleOnlineOrders) && paymentStatus === "paid";
      const restSettlementStatus = autoSettle ? "settled" : "pending";
      const deliverySettlementStatus = autoSettle && riderUid ? "settled" : "pending";
      const autoRestRef = autoSettle ? `stl_auto_${crypto.randomBytes(5).toString("hex")}` : "";
      const autoDeliveryRef = autoSettle && riderUid ? `stl_auto_${crypto.randomBytes(5).toString("hex")}` : "";
      const distribution = {
        orderId,
        paymentId: resolvedPaymentId,
        paymentMethod,
        paymentStatus,
        customerUid,
        restaurantId,
        restaurantOwnerId,
        restaurantName,
        riderUid,
        riderName,
        subtotal: split.subtotal,
        discount: split.discount,
        grossFoodAmount: split.grossFoodAmount,
        deliveryFee: split.deliveryFee,
        applicableCharges: split.applicableCharges,
        totalOrderAmount: split.totalOrderAmount,
        restaurantCommissionPct: split.restaurantCommissionPct,
        restaurantCommissionAmount: split.restaurantCommissionAmount,
        restaurantAmount: split.restaurantAmount,
        deliveryPlatformFeePct: split.deliveryPlatformFeePct,
        deliveryPlatformFeeAmount: split.deliveryPlatformFeeAmount,
        deliveryPartnerAmount: split.deliveryPartnerAmount,
        adminCommissionAmount: split.adminCommissionAmount,
        adminAmount: split.adminAmount,
        restaurantSettlementStatus: restSettlementStatus,
        deliverySettlementStatus,
        adminSettlementStatus: "settled",
        adminSettlementRef: `plat_${orderId.slice(-10)}`,
        ...autoRestRef ? { restaurantSettlementRef: autoRestRef } : {},
        ...autoDeliveryRef ? { deliverySettlementRef: autoDeliveryRef } : {},
        splitSignature
      };
      const transactions = [
        {
          id: `${orderId}_restaurant`,
          orderId,
          distributionId: orderId,
          paymentId: resolvedPaymentId,
          paymentMethod,
          recipientType: "restaurant",
          recipientUid: restaurantOwnerId,
          recipientScope: `restaurant:${restaurantOwnerId}`,
          recipientName: restaurantName,
          restaurantId,
          restaurantOwnerId,
          restaurantName,
          customerUid,
          grossAmount: split.grossFoodAmount,
          commissionPct: split.restaurantCommissionPct,
          commissionDeducted: split.restaurantCommissionAmount,
          applicableCharges: 0,
          netAmount: split.restaurantAmount,
          settlementStatus: restSettlementStatus,
          ...autoRestRef ? { settlementRef: autoRestRef, settledByUid: authUser.uid } : {}
        },
        {
          id: `${orderId}_delivery`,
          orderId,
          distributionId: orderId,
          paymentId: resolvedPaymentId,
          paymentMethod,
          recipientType: "delivery_partner",
          recipientUid: riderUid,
          recipientScope: `delivery:${riderUid}`,
          recipientName: riderName || "Delivery Partner",
          restaurantId,
          restaurantOwnerId,
          restaurantName,
          customerUid,
          grossAmount: split.deliveryFee,
          commissionPct: split.deliveryPlatformFeePct,
          commissionDeducted: split.deliveryPlatformFeeAmount,
          applicableCharges: 0,
          netAmount: split.deliveryPartnerAmount,
          settlementStatus: deliverySettlementStatus,
          ...autoDeliveryRef ? { settlementRef: autoDeliveryRef, settledByUid: authUser.uid } : {}
        },
        {
          id: `${orderId}_admin`,
          orderId,
          distributionId: orderId,
          paymentId: resolvedPaymentId,
          paymentMethod,
          recipientType: "admin",
          recipientUid: "platform_admin",
          recipientScope: "admin:platform",
          recipientName: "Cravix Platform",
          restaurantId,
          restaurantOwnerId,
          restaurantName,
          customerUid,
          grossAmount: split.totalOrderAmount,
          commissionPct: split.restaurantCommissionPct,
          commissionDeducted: split.adminCommissionAmount,
          applicableCharges: split.applicableCharges,
          netAmount: split.adminAmount,
          settlementStatus: "settled",
          settlementRef: `plat_${orderId.slice(-10)}`,
          settledByUid: "platform_admin"
        }
      ];
      res.json({
        alreadyDistributed: false,
        distribution,
        transactions
      });
    } catch (err) {
      console.error("Payment distribute error:", err);
      res.status(500).json({ error: "Failed to compute backend payment distribution." });
    }
  });
  app.post("/api/payments/settle", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required for payout settlement." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can authorize payout settlements." });
        return;
      }
      const body = req.body || {};
      const transactionId = String(body.transactionId || "").trim();
      const targetStatus = body.targetStatus === "processing" ? "processing" : "settled";
      if (!/^[a-zA-Z0-9_-]{3,160}$/.test(transactionId)) {
        res.status(400).json({ error: "Valid transactionId is required." });
        return;
      }
      try {
        const mongoTx = await fetchMongoDocByPath(`paymentTransactions/${transactionId}`);
        if (!mongoTx) {
          res.status(404).json({ error: "Transaction record not found in MongoDB." });
          return;
        }
        if (mongoTx.settlementStatus === "settled" || mongoTx.settlementStatus === "voided") {
          res.status(409).json({
            error: `Cannot update transaction: status is already ${mongoTx.settlementStatus}.`,
            code: "TERMINAL_SETTLEMENT_STATE"
          });
          return;
        }
        if (targetStatus === "processing" && mongoTx.settlementStatus === "processing") {
          res.status(409).json({
            error: "Transaction is already marked processing.",
            code: "ALREADY_PROCESSING"
          });
          return;
        }
      } catch (lookupErr) {
        console.error("MongoDB transaction lookup error:", lookupErr);
        res.status(502).json({ error: "Unable to verify transaction state in MongoDB. Please retry." });
        return;
      }
      const settlementRef = targetStatus === "settled"
        ? `stl_crx_${crypto.randomBytes(6).toString("hex")}`
        : `prc_crx_${crypto.randomBytes(4).toString("hex")}`;
      res.json({
        authorized: true,
        transactionId,
        targetStatus,
        settlementRef,
        settledByUid: authUser.uid
      });
    } catch (err) {
      console.error("Payment settle error:", err);
      res.status(500).json({ error: "Failed to authorize payout settlement." });
    }
  });
  app.post("/api/payments/settle-batch", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required for batch settlement." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can run batch settlements." });
        return;
      }
      const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: "At least one pending payout transaction is required." });
        return;
      }
      const uniqueTxIds = [];
      const seenTxIds = new Set();
      for (const item of rawItems) {
        const txId = String(item?.transactionId || "").trim();
        if (!/^[a-zA-Z0-9_-]{3,160}$/.test(txId)) continue;
        if (seenTxIds.has(txId)) continue;
        seenTxIds.add(txId);
        uniqueTxIds.push(txId);
      }
      if (uniqueTxIds.length === 0) {
        res.status(400).json({ error: "No valid transaction IDs were provided." });
        return;
      }
      const lookupResults = await Promise.all(
        uniqueTxIds.map(async (txId) => {
          try {
            const mongoTx = await fetchMongoDocByPath(`paymentTransactions/${txId}`);
            return { txId, mongoTx, lookupFailed: false };
          } catch (err) {
            console.warn(`Batch lookup failed for ${txId}:`, err instanceof Error ? err.message : err);
            return { txId, mongoTx: null, lookupFailed: true };
          }
        })
      );
      const batchRef = `batch_crx_${crypto.randomBytes(5).toString("hex")}`;
      const settlements = [];
      let skippedCount = 0;
      for (const { txId, mongoTx, lookupFailed } of lookupResults) {
        if (lookupFailed || !mongoTx || mongoTx.settlementStatus === "settled" || mongoTx.settlementStatus === "voided") {
          skippedCount += 1;
          continue;
        }
        const settlementRef = `${batchRef}_${settlements.length + 1}`;
        settlements.push({
          transactionId: txId,
          settlementRef,
          settledByUid: authUser.uid
        });
      }
      if (settlements.length === 0) {
        res.status(409).json({ error: "No eligible pending payouts remained to settle." });
        return;
      }
      res.json({
        authorized: true,
        batchRef,
        settlements,
        skippedCount
      });
    } catch (err) {
      console.error("Batch settlement error:", err);
      res.status(500).json({ error: "Failed to run batch settlement." });
    }
  });
  app.get("/api/mongodb/status", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to inspect MongoDB status." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can access MongoDB database diagnostics." });
        return;
      }
      const summary = await getMongoDashboardSummary();
      res.json(summary);
    } catch (err) {
      console.error("MongoDB status error:", err);
      res.status(500).json({ error: "Failed to inspect MongoDB database status." });
    }
  });
  app.post("/api/mongodb/test", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to test MongoDB connection." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can test MongoDB connectivity." });
        return;
      }
      const testResult = await testMongoConnection();
      if (!testResult.connected) {
        res.status(testResult.configured ? 503 : 200).json({
          configured: testResult.configured,
          connected: false,
          dbName: testResult.dbName,
          sanitizedHost: testResult.sanitizedHost,
          latencyMs: testResult.latencyMs,
          error: testResult.error
        });
        return;
      }
      const summary = await getMongoDashboardSummary();
      res.json({
        ...summary,
        latencyMs: testResult.latencyMs
      });
    } catch (err) {
      console.error("MongoDB test error:", err);
      res.status(500).json({ error: "Failed to test MongoDB connection." });
    }
  });
  app.post("/api/mongodb/sync-bulk", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to sync MongoDB database." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can execute bulk MongoDB sync." });
        return;
      }
      const conn = await getMongoConnection();
      if (!conn.connected) {
        res.status(conn.configured ? 503 : 400).json({
          error: conn.error || "MongoDB is not connected. Set MONGODB_URI in server secrets first."
        });
        return;
      }
      const body = req.body || {};
      const synced = await bulkSyncSnapshotToMongo({
        restaurants: body.restaurants,
        menuItems: body.menuItems,
        orders: body.orders,
        coupons: body.coupons,
        distributions: body.distributions,
        transactions: body.transactions
      });
      const summary = await getMongoDashboardSummary();
      res.json({
        synced,
        summary
      });
    } catch (err) {
      console.error("MongoDB bulk sync error:", err);
      res.status(500).json({ error: "Failed to synchronize data into MongoDB." });
    }
  });
  app.post("/api/mongodb/sync-event", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required for MongoDB sync." });
        return;
      }
      const body = req.body || {};
      const entityType = String(body.entityType || "").trim();
      const payload = body.payload && typeof body.payload === "object" ? body.payload : null;
      if (!entityType || !payload) {
        res.status(400).json({ error: "Valid entityType and payload object are required." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        let authorized = false;
        if (entityType === "order") {
          const orderId = String(payload.orderId || payload.id || "").trim();
          if (payload.userId === authUser.uid) {
            authorized = true;
          } else if (/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
            try {
              const mongoOrder = await fetchMongoDocByPath(`orders/${orderId}`);
              if (
                mongoOrder &&
                (mongoOrder.userId === authUser.uid ||
                  mongoOrder.restaurantOwnerId === authUser.uid ||
                  mongoOrder.riderUid === authUser.uid)
              ) {
                authorized = true;
              }
            } catch {
            }
          }
        } else if (entityType === "review") {
          authorized = payload.userId === authUser.uid;
        } else if (entityType === "restaurant" || entityType === "menuItem") {
          const isApprovedRestPartner = await verifyApprovedPartner(authUser, "restaurant");
          if (isApprovedRestPartner) {
            const restId = String(payload.restaurantId || payload.id || "").trim();
            if (payload.ownerId === authUser.uid) {
              authorized = true;
            } else if (/^[a-zA-Z0-9_-]{1,128}$/.test(restId)) {
              try {
                const mongoRest = await fetchMongoDocByPath(`restaurants/${restId}`);
                if (mongoRest && mongoRest.ownerId === authUser.uid) {
                  authorized = true;
                }
              } catch {
              }
            }
          }
        } else if (entityType === "distribution") {
          authorized = payload.customerUid === authUser.uid;
        } else if (entityType === "deliveryPartner") {
          const isApprovedDelivery = await verifyApprovedPartner(authUser, "delivery_partner");
          if (isApprovedDelivery && payload.uid === authUser.uid) {
            authorized = true;
          }
        } else if (entityType === "assignmentLog") {
          const isApprovedRest = await verifyApprovedPartner(authUser, "restaurant");
          const isApprovedDelivery = await verifyApprovedPartner(authUser, "delivery_partner");
          if ((isApprovedRest || isApprovedDelivery) && payload.actorUid === authUser.uid) {
            authorized = true;
          }
        } else if (entityType === "notification") {
          const notSuspended = await isCallerNotSuspended(authUser);
          if (notSuspended && (payload.actorUid === authUser.uid || payload.recipientUid === authUser.uid)) {
            authorized = true;
          }
        } else if (entityType === "supportTicket") {
          const notSuspended = await isCallerNotSuspended(authUser);
          if (notSuspended && payload.userId === authUser.uid) {
            authorized = true;
          }
        } else if (entityType === "accountActivityLog") {
          if (payload.targetUid === authUser.uid && payload.actionType === "first_login_password_changed") {
            authorized = true;
          }
        }
        if (!authorized) {
          res.status(403).json({ error: "Unauthorized MongoDB sync event." });
          return;
        }
      }
      const result = await syncEntityToMongo({ entityType, payload });
      res.json(result);
    } catch (err) {
      console.error("MongoDB sync event error:", err);
      res.status(500).json({ error: "Failed to sync event to MongoDB." });
    }
  });
  app.get("/api/mongodb/orders", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to query MongoDB orders." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      const result = await queryMongoOrders({
        isAdmin: isAuthorizedAdmin,
        callerUid: authUser.uid,
        status: req.query?.status,
        search: req.query?.search,
        limit: req.query?.limit
      });
      res.json(result);
    } catch (err) {
      console.error("MongoDB orders query error:", err);
      res.status(500).json({ error: "Failed to query orders from MongoDB." });
    }
  });
  app.post("/api/dispatch/log", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to record dispatch events." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      const isApprovedRest = !isAuthorizedAdmin && (await verifyApprovedPartner(authUser, "restaurant"));
      const isApprovedDelivery = !isAuthorizedAdmin && !isApprovedRest && (await verifyApprovedPartner(authUser, "delivery_partner"));
      if (!isAuthorizedAdmin && !isApprovedRest && !isApprovedDelivery) {
        res.status(403).json({ error: "Only approved partners or admin can log dispatch events." });
        return;
      }
      const body = req.body || {};
      const synced = [];
      if (body.log && typeof body.log === "object") {
        const logPayload = {
          ...body.log,
          actorUid: isAuthorizedAdmin ? body.log.actorUid || authUser.uid : authUser.uid
        };
        const r = await syncEntityToMongo({ entityType: "assignmentLog", payload: logPayload });
        synced.push(r);
      } else if (!body.order && !body.partner && body.orderId && body.eventType) {
        const logPayload = {
          ...body,
          actorUid: isAuthorizedAdmin ? body.actorUid || authUser.uid : authUser.uid
        };
        const r = await syncEntityToMongo({ entityType: "assignmentLog", payload: logPayload });
        synced.push(r);
      }
      if (body.order && typeof body.order === "object") {
        const r = await syncEntityToMongo({ entityType: "order", payload: body.order });
        synced.push(r);
      }
      if (body.partner && typeof body.partner === "object") {
        const r = await syncEntityToMongo({ entityType: "deliveryPartner", payload: body.partner });
        synced.push(r);
      }
      res.json({ ok: true, synced });
    } catch (err) {
      console.error("Dispatch log sync error:", err);
      res.status(500).json({ error: "Failed to record dispatch audit event." });
    }
  });
  app.get("/api/dispatch/logs/:orderId", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to view dispatch logs." });
        return;
      }
      const orderId = String(req.params.orderId || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
        res.status(400).json({ error: "Valid orderId is required." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        const mongoOrder = await fetchMongoDocByPath(`orders/${orderId}`);
        const isAllowed =
          mongoOrder &&
          (mongoOrder.userId === authUser.uid ||
            mongoOrder.restaurantOwnerId === authUser.uid ||
            mongoOrder.riderUid === authUser.uid ||
            mongoOrder.pendingOfferRiderUid === authUser.uid);
        if (!isAllowed) {
          res.status(403).json({ error: "Not authorized to inspect dispatch logs for this order." });
          return;
        }
      }
      const result = await queryMongoAssignmentLogs({ orderId, limit: req.query?.limit });
      res.json(result);
    } catch (err) {
      console.error("Dispatch logs query error:", err);
      res.status(500).json({ error: "Failed to query dispatch logs." });
    }
  });
  app.post("/api/admin/generate-temp-password", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can generate partner credentials." });
        return;
      }
      const body = req.body || {};
      const count = Math.min(50, Math.max(1, Number(body.count) || 1));
      if (count > 1) {
        const passwords = Array.from({ length: count }, () => generateStrongTemporaryPassword(14));
        res.json({
          passwords,
          generatedAt: new Date().toISOString(),
          expiresNote: "Shown once only. Partner must change password on first login."
        });
        return;
      }
      const tempPassword = generateStrongTemporaryPassword(14);
      res.json({
        tempPassword,
        passwords: [tempPassword],
        generatedAt: new Date().toISOString(),
        expiresNote: "Shown once only. Partner must change password on first login."
      });
    } catch (err) {
      console.error("Temp password generation error:", err);
      res.status(500).json({ error: "Failed to generate secure temporary password." });
    }
  });
  app.post("/api/admin/export", async (req, res) => {
    try {
      const authUser = await verifyFirebaseAuthToken(req);
      if (!authUser) {
        res.status(401).json({ error: "Authentication required for reports export." });
        return;
      }
      const isAuthorizedAdmin = await verifyAdminCaller(authUser);
      if (!isAuthorizedAdmin) {
        res.status(403).json({ error: "Only Cravix Admin can export platform reports." });
        return;
      }
      const body = req.body || {};
      const dataset = String(body.dataset || "orders").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "orders";
      const format = body.format === "json" ? "json" : "csv";
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
      const filename = `cravix_${dataset}_${new Date().toISOString().slice(0, 10)}.${format}`;
      if (format === "json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send(JSON.stringify({ dataset, exportedAt: new Date().toISOString(), count: rows.length, rows }, null, 2));
        return;
      }
      if (rows.length === 0) {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send("message\nNo records in selected filter\n");
        return;
      }
      const headers = Array.from(
        rows.reduce((set, row) => {
          if (row && typeof row === "object") {
            Object.keys(row).forEach((k) => set.add(k));
          }
          return set;
        }, new Set())
      );
      const csvLines = [
        headers.map(sanitizeCsvCell).join(","),
        ...rows.map((row) =>
          headers
            .map((key) => {
              const rawVal = row && typeof row === "object" ? row[key] : "";
              const normalized =
                rawVal !== null && typeof rawVal === "object" ? JSON.stringify(rawVal) : rawVal;
              return sanitizeCsvCell(normalized);
            })
            .join(",")
        )
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(csvLines.join("\n"));
    } catch (err) {
      console.error("Admin report export error:", err);
      res.status(500).json({ error: "Failed to generate platform export." });
    }
  });
  const contactRateMap = new Map();
  const ALLOWED_CONTACT_TOPICS = new Set([
    "General Inquiry",
    "Customer Order Help",
    "Restaurant Onboarding",
    "Delivery Partner Support"
  ]);
  app.post("/api/contact", async (req, res) => {
    try {
      const clientIp = String(
        req.headers["x-forwarded-for"]?.toString().split(",")[0] ||
        req.socket?.remoteAddress ||
        "unknown"
      ).trim().slice(0, 64);
      const nowMs = Date.now();
      const windowMs = 10 * 60 * 1000;
      const recentHits = (contactRateMap.get(clientIp) || []).filter((ts) => nowMs - ts < windowMs);
      if (recentHits.length >= 5) {
        res.status(429).json({ error: "Too many messages sent recently. Please wait a few minutes and try again." });
        return;
      }

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 150) : "";
      const rawTopic = typeof body.topic === "string" ? body.topic.trim() : "General Inquiry";
      const topic = ALLOWED_CONTACT_TOPICS.has(rawTopic) ? rawTopic : "General Inquiry";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 1200) : "";

      if (name.length < 2) {
        res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "Please enter a valid email address." });
        return;
      }
      if (message.length < 10) {
        res.status(400).json({ error: "Please enter your message (at least 10 characters)." });
        return;
      }

      const conn = await getMongoConnection();
      if (!conn.connected || !conn.db) {
        res.status(503).json({ error: "Support inbox is temporarily unavailable. Please try again shortly." });
        return;
      }

      const ticketId = `tkt_${nowMs}_${crypto.randomBytes(3).toString("hex")}`;
      const nowDate = new Date(nowMs);
      const ticketDoc = {
        _docId: ticketId,
        id: ticketId,
        userId: `guest_${crypto.createHash("sha256").update(email).digest("hex").slice(0, 16)}`,
        userName: name,
        userEmail: email,
        userRole: "visitor",
        category: topic,
        subject: `Contact Form: ${topic}`,
        message,
        source: "landing_contact_form",
        status: "open",
        createdAt: nowDate,
        updatedAt: nowDate
      };
      await conn.db.collection(MONGO_COLLECTIONS.SUPPORT_TICKETS).insertOne(ticketDoc);
      emitDbChange({
        collectionKey: "supportTickets",
        docId: ticketId,
        path: `supportTickets/${ticketId}`,
        op: "set"
      });

      const notifId = `notif_${nowMs}_${crypto.randomBytes(3).toString("hex")}`;
      await conn.db.collection(MONGO_COLLECTIONS.NOTIFICATIONS).insertOne({
        _docId: notifId,
        id: notifId,
        recipientRole: "admin",
        type: "support_ticket",
        title: `New Contact Inquiry (${topic})`,
        message: `${name} (${email}): ${message.slice(0, 120)}`,
        isRead: false,
        createdAt: nowDate,
        updatedAt: nowDate
      });
      emitDbChange({
        collectionKey: "notifications",
        docId: notifId,
        path: `notifications/${notifId}`,
        op: "set"
      });

      recentHits.push(nowMs);
      contactRateMap.set(clientIp, recentHits);
      res.json({ ok: true, ticketId });
    } catch (err) {
      console.error("Landing contact inquiry error:", err);
      res.status(500).json({ error: "Unable to send your message right now. Please try again." });
    }
  });
  app.post("/api/gemini/maps-nearby", async (req, res) => {
    try {
      const body = req.body;
      const city = String(body.city || "Bengaluru").slice(0, 80);
      const locality = String(body.locality || "Indiranagar").slice(0, 100);
      const latitude = Number(body.latitude);
      const longitude = Number(body.longitude);
      const userQuery = String(
        body.query || "Best restaurants, cafes, and popular local food spots nearby"
      ).slice(0, 300);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        res.status(400).json({ error: "Valid latitude and longitude coordinates are required." });
        return;
      }
      const ai = getGenAIClient();
      const prompt = `Location: ${locality}, ${city}. Request: ${userQuery}. Summarize the top matching real restaurants or food spots right around these coordinates with signature dishes, atmosphere, and price vibe.`;
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction: "You are a local dining guide for Cravix users across India. Provide concise, accurate summaries of real nearby dining spots grounded via Google Maps. Highlight notable dishes, rating vibe, and what makes each place worth visiting. Use clean markdown bullet points.",
          tools: [{ googleMaps: {} }],
          toolConfig: {
            retrievalConfig: {
              latLng: { latitude, longitude }
            }
          }
        }
      });
      const places = extractMapsGrounding(response);
      res.json({
        text: response.text || "No grounded dining summary was returned for this query.",
        modelUsed: "gemini-4-hydrogen",
        places
      });
    } catch (err) {
      const resolved = resolveErrorResponse(err);
      console.error("Maps grounding endpoint error:", err);
      res.status(resolved.status).json({ error: resolved.message });
    }
  });
  app.post("/api/gemini/chat", async (req, res) => {
    try {
      const body = req.body;
      const message = String(body.message || "").trim().slice(0, 2e3);
      if (!message) {
        res.status(400).json({ error: "Message text is required." });
        return;
      }
      const mode = body.mode === "fast" ? "fast" : "maps";
      const model = mode === "fast" ? "gemini-3.1-flash-lite" : "gemini-4-hydrogen";
      const ctx = body.context || {};
      const historyItems = Array.isArray(body.history) ? body.history.slice(-16).filter(
        (item) => (item.role === "user" || item.role === "model") && typeof item.text === "string" && item.text.trim().length > 0
      ).map((item) => ({
        role: item.role,
        parts: [{ text: item.text.slice(0, 4e3) }]
      })) : [];
      const systemParts = [
        "You are the Cravix Dining & Culinary Concierge.",
        `Active customer location: ${ctx.locality || "Indiranagar"}, ${ctx.city || "Bengaluru"}.`,
        ctx.pureVegOnly ? "Preference: Pure Vegetarian filter is currently active \u2014 prioritize vegetarian dishes and pure-veg kitchens." : "Preference: All cuisines (Veg & Non-Veg).",
        ctx.cartSummary ? `Current bag contents: ${ctx.cartSummary}.` : "Current bag is empty.",
        ctx.partnerSummary ? `Available Cravix delivery partners in this area: ${ctx.partnerSummary}.` : "",
        mode === "maps" ? "Use Google Maps grounding whenever the user asks about real restaurants, cafes, neighborhoods, ratings, or nearby places. Keep responses clear, well-structured, and appetizing." : "Respond briskly with actionable dish recommendations, flavor pairings, or budget meal plans tailored to Indian dining prices in INR (\u20B9)."
      ].filter(Boolean).join("\n");
      const hasCoords = typeof ctx.latitude === "number" && Number.isFinite(ctx.latitude) && typeof ctx.longitude === "number" && Number.isFinite(ctx.longitude);
      const ai = getGenAIClient();
      const chat = ai.chats.create({
        model,
        history: historyItems,
        config: mode === "maps" ? {
          systemInstruction: systemParts,
          tools: [{ googleMaps: {} }],
          ...hasCoords ? {
            toolConfig: {
              retrievalConfig: {
                latLng: {
                  latitude: ctx.latitude,
                  longitude: ctx.longitude
                }
              }
            }
          } : {}
        } : {
          systemInstruction: systemParts,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
        }
      });
      const response = await chat.sendMessage({ message });
      const places = mode === "maps" ? extractMapsGrounding(response) : [];
      res.json({
        text: response.text || "I could not generate a reply for that prompt.",
        modelUsed: model,
        places
      });
    } catch (err) {
      const resolved = resolveErrorResponse(err);
      console.error("Gemini chat endpoint error:", err);
      res.status(resolved.status).json({ error: resolved.message });
    }
  });
  let viteServer = null;
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const disableHmr = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      configFile: path.resolve(ROOT_DIR, "vite.config.js"),
      server: {
        middlewareMode: true,
        ...disableHmr ? { hmr: false, ws: false } : {}
      },
      appType: "spa"
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }
  const PORT = resolvePort();
  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Cravix full-stack server running on http://0.0.0.0:${PORT}`);
  });
  const shutdown = async () => {
    httpServer.close();
    await closeMongoConnection();
    if (viteServer) {
      await viteServer.close();
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
