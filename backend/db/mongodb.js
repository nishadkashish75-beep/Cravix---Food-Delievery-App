import { MongoClient } from "mongodb";

export const MONGO_COLLECTIONS = Object.freeze({
  ORDERS: "orders",
  RESTAURANTS: "restaurants",
  MENU_ITEMS: "menuItems",
  COUPONS: "coupons",
  PAYMENT_DISTRIBUTIONS: "paymentDistributions",
  PAYMENT_TRANSACTIONS: "paymentTransactions",
  REVIEWS: "reviews",
  DELIVERY_PARTNERS: "deliveryPartners",
  ASSIGNMENT_LOGS: "assignmentLogs",
  USERS: "users",
  NOTIFICATIONS: "notifications",
  SUPPORT_TICKETS: "supportTickets",
  ACCOUNT_ACTIVITY_LOGS: "accountActivityLogs"
});

const VALID_ORDER_STATUSES = new Set([
  "placed",
  "confirmed",
  "finding_partner",
  "partner_assigned",
  "partner_reached",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "out_for_delivery",
  "delivered",
  "cancelled"
]);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

let mongoClient = null;
let mongoDb = null;
let connectPromise = null;
let indexesEnsured = false;
let lastConnectionError = "";

function getConfiguredUri() {
  const raw = String(process.env.MONGODB_URI || "").trim();
  if (!raw) return "";
  if (!raw.startsWith("mongodb://") && !raw.startsWith("mongodb+srv://")) {
    return "";
  }
  return raw;
}

function resolveDatabaseName(uri) {
  const explicit = String(process.env.MONGODB_DB_NAME || "").trim();
  if (explicit && /^[a-zA-Z0-9_-]{1,64}$/.test(explicit)) {
    return explicit;
  }
  if (uri) {
    try {
      const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, "");
      const afterAt = withoutScheme.includes("@") ? withoutScheme.split("@").pop() : withoutScheme;
      const slashIdx = afterAt.indexOf("/");
      if (slashIdx !== -1) {
        const dbSegment = afterAt.slice(slashIdx + 1).split("?")[0].trim();
        if (dbSegment && /^[a-zA-Z0-9_-]{1,64}$/.test(dbSegment)) {
          return dbSegment;
        }
      }
    } catch {
    }
  }
  return "cravix";
}

function getSanitizedHost(uri) {
  if (!uri) return "";
  try {
    const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, "");
    const afterAt = withoutScheme.includes("@") ? withoutScheme.split("@").pop() : withoutScheme;
    const hostPart = afterAt.split("/")[0].split("?")[0].trim();
    return hostPart.slice(0, 120);
  } catch {
    return "mongodb-cluster";
  }
}

function sanitizeMongoError(err) {
  const msg = err instanceof Error ? err.message : String(err || "MongoDB connection failed");
  return msg.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, "mongodb$1://***:***@" );
}

function isSrvDnsError(uri, err) {
  if (!uri.startsWith("mongodb+srv://")) return false;
  const msg = err instanceof Error ? err.message : String(err || "");
  return /query(?:Srv|Txt)\s+(?:ECONNREFUSED|ETIMEOUT|ESERVFAIL|EAI_AGAIN|ENOTFOUND)/i.test(msg);
}

async function queryDohRecords(name, type) {
  const endpoints = [
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`
  ];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(4000)
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (Array.isArray(json?.Answer) && json.Answer.length > 0) {
        return json.Answer;
      }
    } catch {
    }
  }
  return [];
}

/**
 * Resolves a mongodb+srv:// URI via DNS-over-HTTPS when Node's c-ares SRV lookup
 * fails (e.g., ECONNREFUSED on Windows DNS adapters), returning a standard mongodb:// seedlist URI.
 */
async function resolveSrvUriFallback(srvUri) {
  const parsed = new URL(srvUri);
  if (parsed.protocol !== "mongodb+srv:" || !parsed.hostname) {
    return "";
  }
  const [srvAnswers, txtAnswers] = await Promise.all([
    queryDohRecords(`_mongodb._tcp.${parsed.hostname}`, "SRV"),
    queryDohRecords(parsed.hostname, "TXT")
  ]);
  const hosts = srvAnswers
    .map((ans) => {
      const parts = String(ans?.data || "").trim().split(/\s+/);
      if (parts.length < 4) return "";
      const port = Number(parts[2]);
      const target = parts[3].replace(/\.$/, "");
      if (!Number.isInteger(port) || port <= 0 || !/^[a-zA-Z0-9.-]+$/.test(target)) {
        return "";
      }
      return `${target}:${port}`;
    })
    .filter(Boolean);
  if (hosts.length === 0) {
    return "";
  }

  const mergedParams = new URLSearchParams(parsed.search);
  const txtQuery = txtAnswers
    .map((ans) => String(ans?.data || "").replace(/"\s+"/g, "").replace(/^"|"$/g, "").trim())
    .filter(Boolean)
    .join("&");
  if (txtQuery) {
    const txtParams = new URLSearchParams(txtQuery);
    for (const [k, v] of txtParams.entries()) {
      if (!mergedParams.has(k)) {
        mergedParams.set(k, v);
      }
    }
  }
  if (!mergedParams.has("tls") && !mergedParams.has("ssl")) {
    mergedParams.set("tls", "true");
  }

  const authPart = parsed.username
    ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
    : "";
  const pathPart = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "/";
  const queryStr = mergedParams.toString();
  return `mongodb://${authPart}${hosts.join(",")}${pathPart}${queryStr ? `?${queryStr}` : ""}`;
}

async function openMongoClientAndDb(targetUri, dbName) {
  const client = new MongoClient(targetUri, {
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 6000,
    maxPoolSize: 15
  });
  try {
    await client.connect();
    const db = client.db(dbName);
    await db.command({ ping: 1 });
    await ensureIndexes(db);
    return { client, db };
  } catch (err) {
    try {
      await client.close();
    } catch {
    }
    throw err;
  }
}

function clampString(val, maxLen = 200) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function clampNum(val, min = 0, max = 1_000_000, fallback = 0) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function safeId(val) {
  const s = String(val || "").trim();
  return SAFE_ID_REGEX.test(s) ? s : "";
}

function normalizeIsoTimestamp(val, fallbackIso) {
  if (typeof val === "string" && val.trim()) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (val && typeof val === "object" && typeof val.seconds === "number") {
    return new Date(val.seconds * 1000).toISOString();
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString();
  }
  return fallbackIso;
}

async function ensureIndexes(db) {
  if (indexesEnsured) return;
  await Promise.all([
    db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ orderId: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ userId: 1, mongoUpdatedAt: -1 }),
    db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ restaurantOwnerId: 1, status: 1 }),
    db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ riderUid: 1, status: 1 }),
    db.collection(MONGO_COLLECTIONS.RESTAURANTS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.RESTAURANTS).createIndex({ city: 1, ownerId: 1 }),
    db.collection(MONGO_COLLECTIONS.MENU_ITEMS).createIndex({ restaurantId: 1, id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.COUPONS).createIndex({ code: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS).createIndex({ orderId: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.REVIEWS).createIndex({ restaurantId: 1, userId: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.DELIVERY_PARTNERS).createIndex({ uid: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.DELIVERY_PARTNERS).createIndex({ isOnline: 1, isAvailable: 1 }),
    db.collection(MONGO_COLLECTIONS.ASSIGNMENT_LOGS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.ASSIGNMENT_LOGS).createIndex({ orderId: 1, mongoUpdatedAt: -1 }),
    db.collection(MONGO_COLLECTIONS.NOTIFICATIONS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.NOTIFICATIONS).createIndex({ recipientUid: 1, mongoUpdatedAt: -1 }),
    db.collection(MONGO_COLLECTIONS.SUPPORT_TICKETS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.SUPPORT_TICKETS).createIndex({ userId: 1, status: 1 }),
    db.collection(MONGO_COLLECTIONS.ACCOUNT_ACTIVITY_LOGS).createIndex({ id: 1 }, { unique: true }),
    db.collection(MONGO_COLLECTIONS.ACCOUNT_ACTIVITY_LOGS).createIndex({ targetUid: 1, mongoUpdatedAt: -1 })
  ]);
  indexesEnsured = true;
}

export async function getMongoConnection() {
  const uri = getConfiguredUri();
  const dbName = resolveDatabaseName(uri);
  const sanitizedHost = getSanitizedHost(uri);

  if (!uri) {
    return {
      configured: false,
      connected: false,
      db: null,
      dbName,
      sanitizedHost: "",
      error: "MONGODB_URI is not configured in server secrets."
    };
  }

  if (mongoClient && mongoDb) {
    return {
      configured: true,
      connected: true,
      db: mongoDb,
      dbName: mongoDb.databaseName,
      sanitizedHost,
      error: ""
    };
  }

  if (!connectPromise) {
    connectPromise = (async () => {
      try {
        const { client, db } = await openMongoClientAndDb(uri, dbName);
        mongoClient = client;
        mongoDb = db;
        lastConnectionError = "";
        return db;
      } catch (err) {
        if (isSrvDnsError(uri, err)) {
          try {
            const fallbackUri = await resolveSrvUriFallback(uri);
            if (fallbackUri) {
              const { client, db } = await openMongoClientAndDb(fallbackUri, dbName);
              mongoClient = client;
              mongoDb = db;
              lastConnectionError = "";
              return db;
            }
          } catch (fallbackErr) {
            lastConnectionError = sanitizeMongoError(fallbackErr);
            mongoClient = null;
            mongoDb = null;
            return null;
          }
        }
        lastConnectionError = sanitizeMongoError(err);
        mongoClient = null;
        mongoDb = null;
        return null;
      } finally {
        connectPromise = null;
      }
    })();
  }

  const db = await connectPromise;
  return {
    configured: true,
    connected: Boolean(db),
    db,
    dbName: db ? db.databaseName : dbName,
    sanitizedHost,
    error: db ? "" : lastConnectionError || "Unable to connect to MongoDB."
  };
}

export async function testMongoConnection() {
  const uri = getConfiguredUri();
  const dbName = resolveDatabaseName(uri);
  const sanitizedHost = getSanitizedHost(uri);

  if (!uri) {
    return {
      configured: false,
      connected: false,
      dbName,
      sanitizedHost: "",
      latencyMs: 0,
      error: "MONGODB_URI is not configured in server secrets."
    };
  }

  const startedAt = Date.now();
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    return {
      configured: true,
      connected: false,
      dbName,
      sanitizedHost,
      latencyMs: Date.now() - startedAt,
      error: conn.error || "Unable to connect to MongoDB."
    };
  }

  try {
    await conn.db.command({ ping: 1 });
    return {
      configured: true,
      connected: true,
      dbName: conn.dbName,
      sanitizedHost,
      latencyMs: Math.max(1, Date.now() - startedAt),
      error: ""
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      dbName: conn.dbName,
      sanitizedHost,
      latencyMs: Date.now() - startedAt,
      error: sanitizeMongoError(err)
    };
  }
}

export async function closeMongoConnection() {
  if (mongoClient) {
    try {
      await mongoClient.close();
    } catch {
    }
  }
  mongoClient = null;
  mongoDb = null;
  connectPromise = null;
  indexesEnsured = false;
}

export async function getMongoDashboardSummary() {
  const startedAt = Date.now();
  const conn = await getMongoConnection();
  if (!conn.configured || !conn.connected || !conn.db) {
    return {
      configured: conn.configured,
      connected: false,
      dbName: conn.dbName,
      sanitizedHost: conn.sanitizedHost,
      latencyMs: 0,
      error: conn.error || "",
      dbStats: null,
      collections: {},
      revenueSummary: null
    };
  }

  const db = conn.db;
  let latencyMs = 0;
  try {
    const pingStart = Date.now();
    await db.command({ ping: 1 });
    latencyMs = Math.max(1, Date.now() - pingStart);
  } catch {
    latencyMs = Math.max(1, Date.now() - startedAt);
  }

  const collectionKeys = [
    MONGO_COLLECTIONS.ORDERS,
    MONGO_COLLECTIONS.RESTAURANTS,
    MONGO_COLLECTIONS.MENU_ITEMS,
    MONGO_COLLECTIONS.COUPONS,
    MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS,
    MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS,
    MONGO_COLLECTIONS.REVIEWS,
    MONGO_COLLECTIONS.DELIVERY_PARTNERS,
    MONGO_COLLECTIONS.ASSIGNMENT_LOGS
  ];

  const collections = {};
  await Promise.all(
    collectionKeys.map(async (colName) => {
      try {
        collections[colName] = await db.collection(colName).estimatedDocumentCount();
      } catch {
        collections[colName] = 0;
      }
    })
  );

  let dbStats = null;
  try {
    const stats = await db.stats();
    dbStats = {
      dataBytes: Number(stats?.dataSize) || 0,
      storageBytes: Number(stats?.storageSize) || 0,
      indexBytes: Number(stats?.indexSize) || 0
    };
  } catch {
  }

  let revenueSummary = {
    grossRevenue: 0,
    completedOrders: 0,
    avgOrderValue: 0
  };
  try {
    const [agg] = await db
      .collection(MONGO_COLLECTIONS.ORDERS)
      .aggregate([
        { $match: { status: { $ne: "cancelled" } } },
        {
          $group: {
            _id: null,
            grossRevenue: { $sum: { $ifNull: ["$totalAmount", 0] } },
            completedOrders: { $sum: 1 },
            avgOrderValue: { $avg: { $ifNull: ["$totalAmount", 0] } }
          }
        }
      ])
      .toArray();
    if (agg) {
      revenueSummary = {
        grossRevenue: Math.round((Number(agg.grossRevenue) || 0) * 100) / 100,
        completedOrders: Number(agg.completedOrders) || 0,
        avgOrderValue: Math.round((Number(agg.avgOrderValue) || 0) * 100) / 100
      };
    }
  } catch {
  }

  return {
    configured: true,
    connected: true,
    dbName: conn.dbName,
    sanitizedHost: conn.sanitizedHost,
    latencyMs,
    error: "",
    dbStats,
    collections,
    revenueSummary
  };
}

function buildSanitizedOrderDoc(raw, nowIso) {
  const orderId = safeId(raw?.orderId || raw?.id);
  if (!orderId) return null;

  /** @type {Record<string, any>} */
  const setFields = {
    orderId,
    mongoUpdatedAt: nowIso
  };

  if (safeId(raw?.userId)) setFields.userId = safeId(raw.userId);
  if (typeof raw?.customerName === "string") setFields.customerName = clampString(raw.customerName, 100);
  if (safeId(raw?.restaurantId)) setFields.restaurantId = safeId(raw.restaurantId);
  if (typeof raw?.restaurantOwnerId === "string") {
    setFields.restaurantOwnerId = clampString(raw.restaurantOwnerId, 128) || "platform_catalog";
  }
  if (typeof raw?.restaurantName === "string") setFields.restaurantName = clampString(raw.restaurantName, 100);
  if (typeof raw?.restaurantLocality === "string") setFields.restaurantLocality = clampString(raw.restaurantLocality, 80);
  if (typeof raw?.deliveryCity === "string") setFields.deliveryCity = clampString(raw.deliveryCity, 60);
  if (typeof raw?.deliveryAddress === "string") setFields.deliveryAddress = clampString(raw.deliveryAddress, 240);
  if (typeof raw?.customerPhone === "string") setFields.customerPhone = clampString(raw.customerPhone, 24);

  if (Array.isArray(raw?.items)) {
    setFields.items = raw.items.slice(0, 20).map((it) => ({
      itemId: clampString(String(it?.itemId || ""), 128),
      name: clampString(it?.name, 100),
      price: clampNum(it?.price, 0, 50000, 0),
      basePrice: clampNum(it?.basePrice ?? it?.price, 0, 50000, 0),
      customizationsPrice: clampNum(it?.customizationsPrice, 0, 50000, 0),
      quantity: Math.round(clampNum(it?.quantity, 1, 20, 1)),
      isVeg: Boolean(it?.isVeg),
      ...(typeof it?.customizationSummary === "string" && it.customizationSummary.trim()
        ? { customizationSummary: clampString(it.customizationSummary, 240) }
        : {})
    }));
  }

  if (raw?.subtotal !== undefined) setFields.subtotal = clampNum(raw.subtotal, 0, 500000, 0);
  if (raw?.deliveryFee !== undefined) setFields.deliveryFee = clampNum(raw.deliveryFee, 0, 5000, 0);
  if (raw?.taxes !== undefined) setFields.taxes = clampNum(raw.taxes, 0, 50000, 0);
  if (raw?.discount !== undefined) setFields.discount = clampNum(raw.discount, 0, 50000, 0);
  if (typeof raw?.couponCode === "string") setFields.couponCode = clampString(raw.couponCode, 32);
  if (raw?.totalAmount !== undefined) setFields.totalAmount = clampNum(raw.totalAmount, 0, 500000, 0);
  if (typeof raw?.paymentMethod === "string") setFields.paymentMethod = clampString(raw.paymentMethod, 40);
  if (typeof raw?.paymentGateway === "string") setFields.paymentGateway = clampString(raw.paymentGateway, 30);
  if (typeof raw?.paymentStatus === "string") setFields.paymentStatus = clampString(raw.paymentStatus, 30);
  if (typeof raw?.paymentId === "string") setFields.paymentId = clampString(raw.paymentId, 80);
  if (typeof raw?.paymentSummary === "string") setFields.paymentSummary = clampString(raw.paymentSummary, 100);
  if (typeof raw?.distributionStatus === "string") setFields.distributionStatus = clampString(raw.distributionStatus, 32);
  if (typeof raw?.status === "string" && VALID_ORDER_STATUSES.has(raw.status)) setFields.status = raw.status;
  if (raw?.deliveryType === "scheduled" || raw?.deliveryType === "immediate") {
    setFields.deliveryType = raw.deliveryType;
  }
  if (typeof raw?.scheduledFor === "string") setFields.scheduledFor = clampString(raw.scheduledFor, 40);
  if (typeof raw?.scheduledSlotLabel === "string") setFields.scheduledSlotLabel = clampString(raw.scheduledSlotLabel, 80);
  if (typeof raw?.riderUid === "string") setFields.riderUid = clampString(raw.riderUid, 128);
  if (typeof raw?.riderName === "string") setFields.riderName = clampString(raw.riderName, 80);
  if (typeof raw?.riderPhone === "string") setFields.riderPhone = clampString(raw.riderPhone, 24);
  if (typeof raw?.assignmentStatus === "string") setFields.assignmentStatus = clampString(raw.assignmentStatus, 40);
  if (typeof raw?.assignmentMode === "string") setFields.assignmentMode = clampString(raw.assignmentMode, 20);
  if (typeof raw?.pendingOfferRiderUid === "string") setFields.pendingOfferRiderUid = clampString(raw.pendingOfferRiderUid, 128);
  if (raw?.estimatedDistanceKm !== undefined) setFields.estimatedDistanceKm = clampNum(raw.estimatedDistanceKm, 0, 500, 0);
  if (typeof raw?.restaurantLat === "number") setFields.restaurantLat = clampNum(raw.restaurantLat, -90, 90, 0);
  if (typeof raw?.restaurantLng === "number") setFields.restaurantLng = clampNum(raw.restaurantLng, -180, 180, 0);
  if (typeof raw?.deliveryLat === "number") setFields.deliveryLat = clampNum(raw.deliveryLat, -90, 90, 0);
  if (typeof raw?.deliveryLng === "number") setFields.deliveryLng = clampNum(raw.deliveryLng, -180, 180, 0);
  if (raw?.etaMinutes !== undefined) setFields.etaMinutes = Math.round(clampNum(raw.etaMinutes, 0, 180, 20));
  if (raw?.rating !== undefined) setFields.rating = Math.round(clampNum(raw.rating, 1, 5, 5));
  if (typeof raw?.review === "string") setFields.review = clampString(raw.review, 300);

  const createdAtIso = normalizeIsoTimestamp(raw?.createdAtIso || raw?.createdAt, nowIso);
  setFields.createdAtIso = createdAtIso;

  return { orderId, setFields, createdAtIso };
}

function buildSanitizedRestaurantDoc(raw, nowIso) {
  const id = safeId(raw?.id || raw?.restaurantId);
  if (!id) return null;
  /** @type {Record<string, any>} */
  const setFields = {
    id,
    mongoUpdatedAt: nowIso
  };
  if (typeof raw?.name === "string") setFields.name = clampString(raw.name, 100);
  if (typeof raw?.city === "string") setFields.city = clampString(raw.city, 60);
  if (typeof raw?.locality === "string") setFields.locality = clampString(raw.locality, 80);
  if (typeof raw?.cuisines === "string") setFields.cuisines = clampString(raw.cuisines, 140);
  if (typeof raw?.featuredDish === "string") setFields.featuredDish = clampString(raw.featuredDish, 80);
  if (typeof raw?.imageUrl === "string") setFields.imageUrl = clampString(raw.imageUrl, 500);
  if (typeof raw?.offerText === "string") setFields.offerText = clampString(raw.offerText, 80);
  if (typeof raw?.ownerId === "string") setFields.ownerId = clampString(raw.ownerId, 128);
  if (raw?.rating !== undefined) setFields.rating = clampNum(raw.rating, 1, 5, 4.5);
  if (raw?.deliveryTimeMins !== undefined) setFields.deliveryTimeMins = Math.round(clampNum(raw.deliveryTimeMins, 5, 180, 28));
  if (raw?.costForTwo !== undefined) setFields.costForTwo = Math.round(clampNum(raw.costForTwo, 50, 20000, 450));
  if (raw?.isPureVeg !== undefined) setFields.isPureVeg = Boolean(raw.isPureVeg);
  if (raw?.isOpen !== undefined) setFields.isOpen = Boolean(raw.isOpen);
  return { id, setFields };
}

function buildSanitizedMenuItemDoc(raw, nowIso) {
  const restaurantId = safeId(raw?.restaurantId);
  const id = safeId(raw?.id || raw?.itemId);
  if (!restaurantId || !id) return null;
  const setFields = {
    id,
    restaurantId,
    mongoUpdatedAt: nowIso
  };
  if (typeof raw?.name === "string") setFields.name = clampString(raw.name, 100);
  if (typeof raw?.category === "string") setFields.category = clampString(raw.category, 60);
  if (typeof raw?.description === "string") setFields.description = clampString(raw.description, 320);
  if (raw?.price !== undefined) setFields.price = clampNum(raw.price, 1, 50000, 199);
  if (raw?.isVeg !== undefined) setFields.isVeg = Boolean(raw.isVeg);
  if (raw?.isBestseller !== undefined) setFields.isBestseller = Boolean(raw.isBestseller);
  if (raw?.isAvailable !== undefined) setFields.isAvailable = Boolean(raw.isAvailable);
  if (raw?.rating !== undefined) setFields.rating = clampNum(raw.rating, 1, 5, 4.5);
  if (typeof raw?.imageUrl === "string") setFields.imageUrl = clampString(raw.imageUrl, 500);
  if (Array.isArray(raw?.customizationGroups)) {
    setFields.customizationGroups = raw.customizationGroups.slice(0, 8);
  }
  return { restaurantId, id, setFields };
}

function buildSanitizedCouponDoc(raw, nowIso) {
  const code = String(raw?.code || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
  if (code.length < 3) return null;
  const setFields = {
    code,
    mongoUpdatedAt: nowIso
  };
  if (typeof raw?.title === "string") setFields.title = clampString(raw.title, 80);
  if (typeof raw?.description === "string") setFields.description = clampString(raw.description, 180);
  if (raw?.discountType === "fixed" || raw?.discountType === "percentage") {
    setFields.discountType = raw.discountType;
  }
  if (raw?.discountValue !== undefined) setFields.discountValue = clampNum(raw.discountValue, 1, 5000, 10);
  if (raw?.maxDiscountAmount !== undefined) setFields.maxDiscountAmount = Math.round(clampNum(raw.maxDiscountAmount, 0, 5000, 100));
  if (raw?.minOrderAmount !== undefined) setFields.minOrderAmount = Math.round(clampNum(raw.minOrderAmount, 0, 50000, 0));
  if (raw?.usageLimit !== undefined) setFields.usageLimit = Math.round(clampNum(raw.usageLimit, 0, 1_000_000, 0));
  if (raw?.usedCount !== undefined) setFields.usedCount = Math.round(clampNum(raw.usedCount, 0, 1_000_000, 0));
  if (raw?.isActive !== undefined) setFields.isActive = Boolean(raw.isActive);
  if (typeof raw?.validUntil === "string") setFields.validUntil = clampString(raw.validUntil, 40);
  return { code, setFields };
}

function buildSanitizedReviewDoc(raw, nowIso) {
  const restaurantId = safeId(raw?.restaurantId);
  const userId = safeId(raw?.userId);
  if (!restaurantId || !userId) return null;
  return {
    restaurantId,
    userId,
    setFields: {
      restaurantId,
      userId,
      authorName: clampString(raw?.authorName, 80) || "Cravix Diner",
      rating: Math.round(clampNum(raw?.rating, 1, 5, 5)),
      comment: clampString(raw?.comment, 500),
      mongoUpdatedAt: nowIso
    }
  };
}

function buildSanitizedDistributionDoc(raw, nowIso) {
  const orderId = safeId(raw?.orderId);
  if (!orderId) return null;
  return {
    orderId,
    setFields: {
      orderId,
      paymentId: clampString(raw?.paymentId, 80),
      paymentMethod: clampString(raw?.paymentMethod, 40),
      paymentStatus: clampString(raw?.paymentStatus, 30),
      customerUid: clampString(raw?.customerUid, 128),
      restaurantId: clampString(raw?.restaurantId, 128),
      restaurantOwnerId: clampString(raw?.restaurantOwnerId, 128),
      restaurantName: clampString(raw?.restaurantName, 100),
      riderUid: clampString(raw?.riderUid, 128),
      riderName: clampString(raw?.riderName, 80),
      subtotal: clampNum(raw?.subtotal, 0, 500000, 0),
      discount: clampNum(raw?.discount, 0, 50000, 0),
      deliveryFee: clampNum(raw?.deliveryFee, 0, 5000, 0),
      applicableCharges: clampNum(raw?.applicableCharges, 0, 50000, 0),
      totalOrderAmount: clampNum(raw?.totalOrderAmount, 0, 500000, 0),
      restaurantAmount: clampNum(raw?.restaurantAmount, 0, 500000, 0),
      deliveryPartnerAmount: clampNum(raw?.deliveryPartnerAmount, 0, 50000, 0),
      adminAmount: clampNum(raw?.adminAmount, 0, 500000, 0),
      restaurantSettlementStatus: clampString(raw?.restaurantSettlementStatus, 30),
      deliverySettlementStatus: clampString(raw?.deliverySettlementStatus, 30),
      adminSettlementStatus: clampString(raw?.adminSettlementStatus, 30),
      mongoUpdatedAt: nowIso
    }
  };
}

function buildSanitizedTransactionDoc(raw, nowIso) {
  const id = safeId(raw?.id);
  if (!id) return null;
  const setFields = {
    id,
    mongoUpdatedAt: nowIso
  };
  if (safeId(raw?.orderId)) setFields.orderId = safeId(raw.orderId);
  if (typeof raw?.recipientType === "string") setFields.recipientType = clampString(raw.recipientType, 30);
  if (typeof raw?.recipientUid === "string") setFields.recipientUid = clampString(raw.recipientUid, 128);
  if (typeof raw?.recipientName === "string") setFields.recipientName = clampString(raw.recipientName, 100);
  if (typeof raw?.restaurantId === "string") setFields.restaurantId = clampString(raw.restaurantId, 128);
  if (raw?.grossAmount !== undefined) setFields.grossAmount = clampNum(raw.grossAmount, 0, 500000, 0);
  if (raw?.commissionDeducted !== undefined) setFields.commissionDeducted = clampNum(raw.commissionDeducted, 0, 500000, 0);
  if (raw?.netAmount !== undefined) setFields.netAmount = clampNum(raw.netAmount, 0, 500000, 0);
  if (typeof raw?.settlementStatus === "string") setFields.settlementStatus = clampString(raw.settlementStatus, 30);
  if (typeof raw?.settlementRef === "string") setFields.settlementRef = clampString(raw.settlementRef, 80);
  if (typeof raw?.settledByUid === "string") setFields.settledByUid = clampString(raw.settledByUid, 128);
  return { id, setFields };
}

function buildSanitizedDeliveryPartnerDoc(raw, nowIso) {
  const uid = safeId(raw?.uid || raw?.id);
  if (!uid) return null;
  const setFields = {
    uid,
    mongoUpdatedAt: nowIso
  };
  if (typeof raw?.displayName === "string") setFields.displayName = clampString(raw.displayName, 100);
  if (typeof raw?.phone === "string") setFields.phone = clampString(raw.phone, 24);
  if (typeof raw?.vehicleType === "string") setFields.vehicleType = clampString(raw.vehicleType, 60);
  if (typeof raw?.city === "string") setFields.city = clampString(raw.city, 60);
  if (typeof raw?.locality === "string") setFields.locality = clampString(raw.locality, 80);
  if (typeof raw?.lat === "number") setFields.lat = clampNum(raw.lat, -90, 90, 0);
  if (typeof raw?.lng === "number") setFields.lng = clampNum(raw.lng, -180, 180, 0);
  if (raw?.isOnline !== undefined) setFields.isOnline = Boolean(raw.isOnline);
  if (raw?.isAvailable !== undefined) setFields.isAvailable = Boolean(raw.isAvailable);
  if (typeof raw?.activeOrderId === "string") setFields.activeOrderId = clampString(raw.activeOrderId, 128);
  if (typeof raw?.locationUpdatedAt === "string") setFields.locationUpdatedAt = clampString(raw.locationUpdatedAt, 40);
  return { uid, setFields };
}

function buildSanitizedAssignmentLogDoc(raw, nowIso) {
  const orderId = safeId(raw?.orderId);
  const id = safeId(raw?.id || raw?.logId || `${orderId || "log"}_${Date.now()}`);
  if (!orderId || !id) return null;
  const setFields = {
    id,
    orderId,
    eventType: clampString(raw?.eventType, 40) || "auto_search_started",
    riderUid: clampString(raw?.riderUid, 128),
    riderName: clampString(raw?.riderName, 80),
    actorUid: clampString(raw?.actorUid, 128),
    actorRole: clampString(raw?.actorRole, 30) || "system",
    note: clampString(raw?.note, 240),
    createdAtIso: normalizeIsoTimestamp(raw?.createdAtIso || raw?.createdAt, nowIso),
    mongoUpdatedAt: nowIso
  };
  if (typeof raw?.distanceKm === "number" && Number.isFinite(raw.distanceKm)) {
    setFields.distanceKm = clampNum(raw.distanceKm, 0, 500, 0);
  }
  return { id, orderId, setFields };
}

function buildSanitizedNotificationDoc(raw, nowIso) {
  const id = safeId(raw?.id || `notif_${Date.now()}`);
  if (!id) return null;
  return {
    id,
    setFields: {
      id,
      recipientUid: clampString(raw?.recipientUid, 128),
      recipientRole: clampString(raw?.recipientRole, 30),
      type: clampString(raw?.type, 50),
      title: clampString(raw?.title, 120),
      message: clampString(raw?.message, 320),
      orderId: clampString(raw?.orderId, 128),
      restaurantId: clampString(raw?.restaurantId, 128),
      isRead: Boolean(raw?.isRead),
      actorUid: clampString(raw?.actorUid, 128),
      createdAtIso: normalizeIsoTimestamp(raw?.createdAtIso || raw?.createdAt, nowIso),
      mongoUpdatedAt: nowIso
    }
  };
}

function buildSanitizedSupportTicketDoc(raw, nowIso) {
  const id = safeId(raw?.id || `tkt_${Date.now()}`);
  if (!id) return null;
  return {
    id,
    setFields: {
      id,
      userId: clampString(raw?.userId, 128),
      userName: clampString(raw?.userName, 100),
      userEmail: clampString(raw?.userEmail, 150),
      userRole: clampString(raw?.userRole, 30),
      category: clampString(raw?.category, 60),
      subject: clampString(raw?.subject, 140),
      message: clampString(raw?.message, 1200),
      orderId: clampString(raw?.orderId, 128),
      restaurantId: clampString(raw?.restaurantId, 128),
      status: clampString(raw?.status, 30) || "open",
      adminReply: clampString(raw?.adminReply, 1000),
      repliedByUid: clampString(raw?.repliedByUid, 128),
      createdAtIso: normalizeIsoTimestamp(raw?.createdAtIso || raw?.createdAt, nowIso),
      mongoUpdatedAt: nowIso
    }
  };
}

function buildSanitizedAccountActivityDoc(raw, nowIso) {
  const id = safeId(raw?.id || `act_${Date.now()}`);
  if (!id) return null;
  return {
    id,
    setFields: {
      id,
      actionType: clampString(raw?.actionType, 60),
      restaurantId: clampString(raw?.restaurantId, 128),
      restaurantName: clampString(raw?.restaurantName, 100),
      targetUid: clampString(raw?.targetUid, 128),
      targetEmail: clampString(raw?.targetEmail, 150),
      actorUid: clampString(raw?.actorUid, 128),
      note: clampString(raw?.note, 240),
      createdAtIso: normalizeIsoTimestamp(raw?.createdAtIso || raw?.createdAt, nowIso),
      mongoUpdatedAt: nowIso
    }
  };
}

export async function syncEntityToMongo({ entityType, payload }) {
  if (!payload || typeof payload !== "object") {
    return { synced: false, skipped: true };
  }
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    return { synced: false, skipped: true, reason: conn.error || "MongoDB unavailable" };
  }

  const db = conn.db;
  const nowIso = new Date().toISOString();

  switch (entityType) {
    case "order": {
      const clean = buildSanitizedOrderDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.ORDERS).updateOne(
        { orderId: clean.orderId },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.ORDERS, id: clean.orderId };
    }
    case "restaurant": {
      const clean = buildSanitizedRestaurantDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.RESTAURANTS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.RESTAURANTS, id: clean.id };
    }
    case "menuItem": {
      const clean = buildSanitizedMenuItemDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.MENU_ITEMS).updateOne(
        { restaurantId: clean.restaurantId, id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.MENU_ITEMS, id: clean.id };
    }
    case "coupon": {
      const clean = buildSanitizedCouponDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.COUPONS).updateOne(
        { code: clean.code },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.COUPONS, id: clean.code };
    }
    case "review": {
      const clean = buildSanitizedReviewDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.REVIEWS).updateOne(
        { restaurantId: clean.restaurantId, userId: clean.userId },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.REVIEWS, id: `${clean.restaurantId}_${clean.userId}` };
    }
    case "distribution": {
      const clean = buildSanitizedDistributionDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS).updateOne(
        { orderId: clean.orderId },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS, id: clean.orderId };
    }
    case "transaction": {
      const clean = buildSanitizedTransactionDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS, id: clean.id };
    }
    case "deliveryPartner": {
      const clean = buildSanitizedDeliveryPartnerDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.DELIVERY_PARTNERS).updateOne(
        { uid: clean.uid },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.DELIVERY_PARTNERS, id: clean.uid };
    }
    case "assignmentLog": {
      const clean = buildSanitizedAssignmentLogDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.ASSIGNMENT_LOGS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.ASSIGNMENT_LOGS, id: clean.id };
    }
    case "notification": {
      const clean = buildSanitizedNotificationDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.NOTIFICATIONS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.NOTIFICATIONS, id: clean.id };
    }
    case "supportTicket": {
      const clean = buildSanitizedSupportTicketDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.SUPPORT_TICKETS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.SUPPORT_TICKETS, id: clean.id };
    }
    case "accountActivityLog": {
      const clean = buildSanitizedAccountActivityDoc(payload, nowIso);
      if (!clean) return { synced: false, skipped: true };
      await db.collection(MONGO_COLLECTIONS.ACCOUNT_ACTIVITY_LOGS).updateOne(
        { id: clean.id },
        { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
        { upsert: true }
      );
      return { synced: true, collection: MONGO_COLLECTIONS.ACCOUNT_ACTIVITY_LOGS, id: clean.id };
    }
    default:
      return { synced: false, skipped: true };
  }
}

export async function bulkSyncSnapshotToMongo({
  restaurants = [],
  menuItems = [],
  orders = [],
  coupons = [],
  distributions = [],
  transactions = []
}) {
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    throw new Error(conn.error || "MongoDB is not connected.");
  }

  const db = conn.db;
  const nowIso = new Date().toISOString();
  const counts = {
    restaurants: 0,
    menuItems: 0,
    orders: 0,
    coupons: 0,
    distributions: 0,
    transactions: 0
  };

  if (Array.isArray(restaurants) && restaurants.length > 0) {
    const ops = [];
    for (const raw of restaurants.slice(0, 500)) {
      const clean = buildSanitizedRestaurantDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.RESTAURANTS).bulkWrite(ops, { ordered: false });
      counts.restaurants = ops.length;
    }
  }

  if (Array.isArray(menuItems) && menuItems.length > 0) {
    const ops = [];
    for (const raw of menuItems.slice(0, 2000)) {
      const clean = buildSanitizedMenuItemDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { restaurantId: clean.restaurantId, id: clean.id },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.MENU_ITEMS).bulkWrite(ops, { ordered: false });
      counts.menuItems = ops.length;
    }
  }

  if (Array.isArray(orders) && orders.length > 0) {
    const ops = [];
    for (const raw of orders.slice(0, 1000)) {
      const clean = buildSanitizedOrderDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { orderId: clean.orderId },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.ORDERS).bulkWrite(ops, { ordered: false });
      counts.orders = ops.length;
    }
  }

  if (Array.isArray(coupons) && coupons.length > 0) {
    const ops = [];
    for (const raw of coupons.slice(0, 200)) {
      const clean = buildSanitizedCouponDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { code: clean.code },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.COUPONS).bulkWrite(ops, { ordered: false });
      counts.coupons = ops.length;
    }
  }

  if (Array.isArray(distributions) && distributions.length > 0) {
    const ops = [];
    for (const raw of distributions.slice(0, 1000)) {
      const clean = buildSanitizedDistributionDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { orderId: clean.orderId },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS).bulkWrite(ops, { ordered: false });
      counts.distributions = ops.length;
    }
  }

  if (Array.isArray(transactions) && transactions.length > 0) {
    const ops = [];
    for (const raw of transactions.slice(0, 3000)) {
      const clean = buildSanitizedTransactionDoc(raw, nowIso);
      if (!clean) continue;
      ops.push({
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean.setFields, $setOnInsert: { mongoCreatedAt: nowIso } },
          upsert: true
        }
      });
    }
    if (ops.length > 0) {
      await db.collection(MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS).bulkWrite(ops, { ordered: false });
      counts.transactions = ops.length;
    }
  }

  return counts;
}

export async function queryMongoOrders({
  isAdmin = false,
  callerUid = "",
  status = "",
  search = "",
  limit = 40
}) {
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    return {
      connected: false,
      orders: []
    };
  }

  const safeLimit = Math.round(clampNum(limit, 1, 200, 40));
  const andConditions = [];

  if (!isAdmin) {
    const uid = safeId(callerUid);
    if (!uid) {
      return { connected: true, orders: [] };
    }
    andConditions.push({
      $or: [{ userId: uid }, { restaurantOwnerId: uid }, { riderUid: uid }]
    });
  }

  const cleanStatus = String(status || "").trim();
  if (cleanStatus && cleanStatus !== "all" && VALID_ORDER_STATUSES.has(cleanStatus)) {
    andConditions.push({ status: cleanStatus });
  }

  const rawSearch = String(search || "").trim().slice(0, 80);
  if (rawSearch) {
    const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(escaped, "i");
    andConditions.push({
      $or: [
        { orderId: rx },
        { restaurantName: rx },
        { customerName: rx },
        { deliveryCity: rx }
      ]
    });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};
  const orders = await conn.db
    .collection(MONGO_COLLECTIONS.ORDERS)
    .find(filter, { projection: { _id: 0 } })
    .sort({ mongoUpdatedAt: -1, createdAtIso: -1 })
    .limit(safeLimit)
    .toArray();

  return {
    connected: true,
    orders
  };
}

export async function queryMongoAssignmentLogs({ orderId, limit = 50 }) {
  const cleanOrderId = safeId(orderId);
  if (!cleanOrderId) return { connected: true, logs: [] };
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    return { connected: false, logs: [] };
  }
  const safeLimit = Math.round(clampNum(limit, 1, 100, 50));
  const logs = await conn.db
    .collection(MONGO_COLLECTIONS.ASSIGNMENT_LOGS)
    .find({ orderId: cleanOrderId }, { projection: { _id: 0 } })
    .sort({ createdAtIso: 1, mongoUpdatedAt: 1 })
    .limit(safeLimit)
    .toArray();
  return {
    connected: true,
    logs
  };
}
