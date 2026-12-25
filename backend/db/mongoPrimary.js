import { EventEmitter } from "node:events";
import { getMongoConnection, MONGO_COLLECTIONS } from "./mongodb.js";
import { SEED_CATALOG } from "../../frontend/src/data/seedCatalog.js";
import { DEFAULT_SEED_COUPONS } from "../../frontend/src/utils/couponHelpers.js";

export const BOOTSTRAPPED_ADMIN_EMAIL = "capstone0735@gmail.com";
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_FIELD_REGEX = /^[a-zA-Z0-9_]{1,64}$/;

export const dbChangeBus = new EventEmitter();
dbChangeBus.setMaxListeners(200);

let seedPromise = null;
let seededConfirmed = false;
let subIndexesEnsured = false;

export const EXTRA_COLLECTIONS = Object.freeze({
  ADMINS: "admins",
  SYSTEM_SETTINGS: "systemSettings",
  USER_ADDRESSES: "userAddresses",
  USER_CHAT_MESSAGES: "userChatMessages"
});

const TIMESTAMP_HINT_KEYS = new Set([
  "createdAt",
  "updatedAt",
  "assignedAt",
  "reachedRestaurantAt",
  "pickedUpAt",
  "deliveredAt",
  "reviewedAt",
  "partnerReviewedAt",
  "provisionedAt",
  "passwordUpdatedAt",
  "lastLoginAt",
  "settledAt",
  "restaurantSettledAt",
  "deliverySettledAt",
  "adminSettledAt",
  "repliedAt",
  "claimedAt"
]);

export function emitDbChange({ collectionKey, docId = "", path = "", op = "write", meta = null }) {
  dbChangeBus.emit("change", {
    collectionKey,
    docId,
    path,
    op,
    meta,
    ts: Date.now()
  });
}

function isValidId(val) {
  return typeof val === "string" && SAFE_ID_REGEX.test(val);
}

/**
 * Resolves a Firestore-style path to a MongoDB collection + filter + key metadata.
 * Supports:
 *   - Top-level collections: "orders", "restaurants", "users", ...
 *   - Top-level docs: "orders/ord_123", "system/commissionConfig", ...
 *   - Subcollections: "restaurants/{id}/menuItems", "restaurants/{id}/reviews",
 *                     "orders/{id}/assignmentLogs", "users/{id}/addresses", "users/{id}/chatMessages"
 *   - Subcollection docs: "restaurants/{id}/menuItems/{itemId}", ...
 */
export function resolveCollectionPath(rawPath, { expectDoc = false } = {}) {
  const clean = String(rawPath || "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!clean) {
    throw new Error("Database path is required.");
  }
  const parts = clean.split("/").filter(Boolean);

  if (expectDoc && parts.length % 2 !== 0) {
    throw new Error(`Invalid document path "${clean}".`);
  }
  if (!expectDoc && parts.length % 2 !== 1) {
    throw new Error(`Invalid collection path "${clean}".`);
  }

  for (let i = 0; i < parts.length; i++) {
    if (!isValidId(parts[i])) {
      throw new Error(`Invalid path segment "${parts[i]}".`);
    }
  }

  if (parts.length === 1 || parts.length === 2) {
    const root = parts[0];
    const docId = parts[1] || "";
    switch (root) {
      case "users":
        return {
          collectionKey: "users",
          mongoCollection: MONGO_COLLECTIONS.USERS,
          docId,
          parentScope: {},
          idField: "uid",
          publicRead: false
        };
      case "restaurants":
        return {
          collectionKey: "restaurants",
          mongoCollection: MONGO_COLLECTIONS.RESTAURANTS,
          docId,
          parentScope: {},
          idField: "id",
          publicRead: true
        };
      case "orders":
        return {
          collectionKey: "orders",
          mongoCollection: MONGO_COLLECTIONS.ORDERS,
          docId,
          parentScope: {},
          idField: "orderId",
          publicRead: false
        };
      case "coupons":
        return {
          collectionKey: "coupons",
          mongoCollection: MONGO_COLLECTIONS.COUPONS,
          docId,
          parentScope: {},
          idField: "code",
          publicRead: false
        };
      case "deliveryPartners":
        return {
          collectionKey: "deliveryPartners",
          mongoCollection: MONGO_COLLECTIONS.DELIVERY_PARTNERS,
          docId,
          parentScope: {},
          idField: "uid",
          publicRead: false
        };
      case "paymentDistributions":
        return {
          collectionKey: "paymentDistributions",
          mongoCollection: MONGO_COLLECTIONS.PAYMENT_DISTRIBUTIONS,
          docId,
          parentScope: {},
          idField: "orderId",
          publicRead: false
        };
      case "paymentTransactions":
        return {
          collectionKey: "paymentTransactions",
          mongoCollection: MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS,
          docId,
          parentScope: {},
          idField: "id",
          publicRead: false
        };
      case "notifications":
        return {
          collectionKey: "notifications",
          mongoCollection: MONGO_COLLECTIONS.NOTIFICATIONS,
          docId,
          parentScope: {},
          idField: "id",
          publicRead: false
        };
      case "supportTickets":
        return {
          collectionKey: "supportTickets",
          mongoCollection: MONGO_COLLECTIONS.SUPPORT_TICKETS,
          docId,
          parentScope: {},
          idField: "id",
          publicRead: false
        };
      case "accountActivityLogs":
        return {
          collectionKey: "accountActivityLogs",
          mongoCollection: MONGO_COLLECTIONS.ACCOUNT_ACTIVITY_LOGS,
          docId,
          parentScope: {},
          idField: "id",
          publicRead: false
        };
      case "admins":
        return {
          collectionKey: "admins",
          mongoCollection: EXTRA_COLLECTIONS.ADMINS,
          docId,
          parentScope: {},
          idField: "uid",
          publicRead: false
        };
      case "system":
        return {
          collectionKey: "system",
          mongoCollection: EXTRA_COLLECTIONS.SYSTEM_SETTINGS,
          docId,
          parentScope: {},
          idField: "_docId",
          publicRead: docId === "platformSettings"
        };
      default:
        throw new Error(`Unsupported collection "${root}".`);
    }
  }

  if (parts.length === 3 || parts.length === 4) {
    const [parentCol, parentId, subCol, subDocId = ""] = parts;
    if (parentCol === "restaurants" && subCol === "menuItems") {
      return {
        collectionKey: "menuItems",
        mongoCollection: MONGO_COLLECTIONS.MENU_ITEMS,
        docId: subDocId,
        parentId,
        parentScope: { restaurantId: parentId },
        idField: "id",
        publicRead: true
      };
    }
    if (parentCol === "restaurants" && subCol === "reviews") {
      return {
        collectionKey: "reviews",
        mongoCollection: MONGO_COLLECTIONS.REVIEWS,
        docId: subDocId,
        parentId,
        parentScope: { restaurantId: parentId },
        idField: "userId",
        publicRead: true
      };
    }
    if (parentCol === "orders" && subCol === "assignmentLogs") {
      return {
        collectionKey: "assignmentLogs",
        mongoCollection: MONGO_COLLECTIONS.ASSIGNMENT_LOGS,
        docId: subDocId,
        parentId,
        parentScope: { orderId: parentId },
        idField: "id",
        publicRead: false
      };
    }
    if (parentCol === "users" && subCol === "addresses") {
      return {
        collectionKey: "addresses",
        mongoCollection: EXTRA_COLLECTIONS.USER_ADDRESSES,
        docId: subDocId,
        parentId,
        parentScope: { userId: parentId },
        idField: "id",
        publicRead: false
      };
    }
    if (parentCol === "users" && subCol === "chatMessages") {
      return {
        collectionKey: "chatMessages",
        mongoCollection: EXTRA_COLLECTIONS.USER_CHAT_MESSAGES,
        docId: subDocId,
        parentId,
        parentScope: { userId: parentId },
        idField: "id",
        publicRead: false
      };
    }
  }

  throw new Error(`Unsupported subcollection path "${clean}".`);
}

function buildDocFilter(resolved, docId) {
  const id = docId || resolved.docId;
  return {
    ...resolved.parentScope,
    $or: [{ _docId: id }, { [resolved.idField]: id }]
  };
}

export function extractDocId(doc, fallbackIdField = "id") {
  if (!doc || typeof doc !== "object") return "";
  if (typeof doc._docId === "string" && doc._docId) return doc._docId;
  if (typeof doc[fallbackIdField] === "string" && doc[fallbackIdField]) return doc[fallbackIdField];
  if (typeof doc.id === "string" && doc.id) return doc.id;
  if (typeof doc.orderId === "string" && doc.orderId) return doc.orderId;
  if (typeof doc.uid === "string" && doc.uid) return doc.uid;
  if (typeof doc.code === "string" && doc.code) return doc.code;
  return "";
}

export function sanitizeDocForClient(doc, resolved) {
  if (!doc || typeof doc !== "object") return null;
  const docId = extractDocId(doc, resolved?.idField || "id");
  const out = {};
  for (const [k, v] of Object.entries(doc)) {
    if (k === "_id" || k === "_docId" || k === "mongoCreatedAt" || k === "mongoUpdatedAt") {
      continue;
    }
    out[k] = v;
  }
  return {
    id: docId,
    data: out
  };
}

function normalizeIncomingValue(val, keyName, nowIso) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "object" && !Array.isArray(val)) {
    if (val.__op === "serverTimestamp") {
      return nowIso;
    }
    if (val.__op === "timestamp" && typeof val.iso === "string") {
      return val.iso;
    }
    if (typeof val.seconds === "number" && typeof val.nanoseconds === "number" && Object.keys(val).length <= 3) {
      return new Date(val.seconds * 1000).toISOString();
    }
    if (val instanceof Date) {
      return val.toISOString();
    }
    const cleanObj = {};
    for (const [k, v] of Object.entries(val)) {
      if (k.startsWith("$")) continue;
      const nv = normalizeIncomingValue(v, k, nowIso);
      if (nv !== undefined) {
        cleanObj[k] = nv;
      }
    }
    return cleanObj;
  }
  if (Array.isArray(val)) {
    return val.map((item) => normalizeIncomingValue(item, "", nowIso)).filter((x) => x !== undefined);
  }
  if (typeof val === "string" && TIMESTAMP_HINT_KEYS.has(keyName)) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return val;
}

function buildUpdateOperators(patchData, nowIso) {
  const $set = { mongoUpdatedAt: nowIso };
  const $inc = {};
  const $unset = {};

  for (const [key, rawVal] of Object.entries(patchData || {})) {
    if (!SAFE_FIELD_REGEX.test(key) || key === "_id" || key === "_docId") continue;
    if (rawVal && typeof rawVal === "object" && !Array.isArray(rawVal)) {
      if (rawVal.__op === "deleteField") {
        $unset[key] = "";
        continue;
      }
      if (rawVal.__op === "increment") {
        const amt = Number(rawVal.amount);
        if (Number.isFinite(amt)) {
          $inc[key] = amt;
        }
        continue;
      }
    }
    const normalized = normalizeIncomingValue(rawVal, key, nowIso);
    if (normalized !== undefined) {
      $set[key] = normalized;
    }
  }

  const ops = { $set };
  if (Object.keys($inc).length > 0) ops.$inc = $inc;
  if (Object.keys($unset).length > 0) ops.$unset = $unset;
  return ops;
}

function buildFullSetDocument(resolved, docId, payload, nowIso) {
  const clean = {};
  for (const [key, rawVal] of Object.entries(payload || {})) {
    if (!SAFE_FIELD_REGEX.test(key) || key === "_id" || key === "_docId") continue;
    if (rawVal && typeof rawVal === "object" && !Array.isArray(rawVal)) {
      if (rawVal.__op === "deleteField") continue;
      if (rawVal.__op === "increment") {
        clean[key] = Number(rawVal.amount) || 0;
        continue;
      }
    }
    const normalized = normalizeIncomingValue(rawVal, key, nowIso);
    if (normalized !== undefined) {
      clean[key] = normalized;
    }
  }

  clean._docId = docId;
  clean.mongoUpdatedAt = nowIso;

  if (resolved.collectionKey === "orders") {
    clean.orderId = docId;
    if (!clean.createdAtIso) {
      clean.createdAtIso = typeof clean.createdAt === "string" ? clean.createdAt : nowIso;
    }
  } else if (resolved.collectionKey === "paymentDistributions") {
    clean.orderId = docId;
  } else if (resolved.collectionKey === "coupons") {
    clean.code = docId;
  } else if (
    resolved.collectionKey === "users" ||
    resolved.collectionKey === "deliveryPartners" ||
    resolved.collectionKey === "admins"
  ) {
    clean.uid = docId;
  } else if (resolved.collectionKey === "reviews") {
    clean.restaurantId = resolved.parentId;
    clean.userId = clean.userId || docId;
  } else if (resolved.collectionKey === "menuItems") {
    clean.restaurantId = resolved.parentId;
    clean.id = docId;
  } else if (resolved.collectionKey === "assignmentLogs") {
    clean.orderId = resolved.parentId;
    clean.id = docId;
    if (!clean.createdAtIso) {
      clean.createdAtIso = typeof clean.createdAt === "string" ? clean.createdAt : nowIso;
    }
  } else if (resolved.collectionKey === "addresses" || resolved.collectionKey === "chatMessages") {
    clean.userId = resolved.parentId;
    clean.id = docId;
  } else if (resolved.collectionKey !== "system") {
    clean.id = docId;
  }

  return clean;
}

export async function ensureSubcollectionIndexes(db) {
  if (subIndexesEnsured) return;
  try {
    await Promise.all([
      db.collection(MONGO_COLLECTIONS.USERS).createIndex({ uid: 1 }, { unique: true, sparse: true }),
      db.collection(EXTRA_COLLECTIONS.SYSTEM_SETTINGS).createIndex({ _docId: 1 }, { unique: true }),
      db.collection(EXTRA_COLLECTIONS.ADMINS).createIndex({ uid: 1 }, { unique: true }),
      db.collection(EXTRA_COLLECTIONS.USER_ADDRESSES).createIndex({ userId: 1, id: 1 }, { unique: true }),
      db.collection(EXTRA_COLLECTIONS.USER_CHAT_MESSAGES).createIndex({ userId: 1, id: 1 }, { unique: true }),
      db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ restaurantId: 1 }),
      db.collection(MONGO_COLLECTIONS.ORDERS).createIndex({ pendingOfferRiderUid: 1 }),
      db.collection(MONGO_COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ recipientScope: 1 }),
      db.collection(MONGO_COLLECTIONS.NOTIFICATIONS).createIndex({ recipientRole: 1 })
    ]);
    subIndexesEnsured = true;
  } catch {
  }
}

export async function ensureCatalogSeededInMongo(db) {
  if (seededConfirmed) return;
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        await ensureSubcollectionIndexes(db);
        const existingRestCount = await db.collection(MONGO_COLLECTIONS.RESTAURANTS).estimatedDocumentCount();
        const nowIso = new Date().toISOString();

        if (existingRestCount === 0) {
          const restOps = [];
          const menuOps = [];
          for (const bundle of SEED_CATALOG) {
            const { id: restId, ...restFields } = bundle.restaurant;
            restOps.push({
              updateOne: {
                filter: { id: restId },
                update: {
                  $setOnInsert: {
                    ...restFields,
                    id: restId,
                    _docId: restId,
                    createdAt: nowIso,
                    updatedAt: nowIso,
                    mongoCreatedAt: nowIso,
                    mongoUpdatedAt: nowIso
                  }
                },
                upsert: true
              }
            });
            for (const item of bundle.menuItems) {
              const { id: itemId, ...itemFields } = item;
              menuOps.push({
                updateOne: {
                  filter: { restaurantId: restId, id: itemId },
                  update: {
                    $setOnInsert: {
                      ...itemFields,
                      id: itemId,
                      _docId: itemId,
                      restaurantId: restId,
                      createdAt: nowIso,
                      updatedAt: nowIso,
                      mongoCreatedAt: nowIso,
                      mongoUpdatedAt: nowIso
                    }
                  },
                  upsert: true
                }
              });
            }
          }
          if (restOps.length > 0) {
            await db.collection(MONGO_COLLECTIONS.RESTAURANTS).bulkWrite(restOps, { ordered: false });
          }
          if (menuOps.length > 0) {
            await db.collection(MONGO_COLLECTIONS.MENU_ITEMS).bulkWrite(menuOps, { ordered: false });
          }
        }

        const existingCouponCount = await db.collection(MONGO_COLLECTIONS.COUPONS).estimatedDocumentCount();
        if (existingCouponCount === 0) {
          const couponOps = DEFAULT_SEED_COUPONS.map((c) => ({
            updateOne: {
              filter: { code: c.code },
              update: {
                $setOnInsert: {
                  ...c,
                  _docId: c.code,
                  createdByUid: "system_seed",
                  createdAt: nowIso,
                  updatedAt: nowIso,
                  mongoCreatedAt: nowIso,
                  mongoUpdatedAt: nowIso
                }
              },
              upsert: true
            }
          }));
          if (couponOps.length > 0) {
            await db.collection(MONGO_COLLECTIONS.COUPONS).bulkWrite(couponOps, { ordered: false });
          }
        }

        seededConfirmed = true;
      } catch (err) {
        console.warn("Mongo catalog bootstrap warning:", err instanceof Error ? err.message : err);
      } finally {
        seedPromise = null;
      }
    })();
  }
  await seedPromise;
}

export async function requireMongoDb() {
  const conn = await getMongoConnection();
  if (!conn.connected || !conn.db) {
    const err = new Error(
      conn.error || "MongoDB connection unavailable. Verify MONGODB_URI in Settings -> Secrets."
    );
    err.statusCode = 503;
    throw err;
  }
  await ensureSubcollectionIndexes(conn.db);
  return conn.db;
}

export async function resolveCallerContext(db, authUser) {
  if (!authUser) {
    return {
      uid: "",
      email: "",
      emailVerified: false,
      isAdmin: false,
      accountRole: "guest",
      isApprovedPartner: false,
      isSuspended: false,
      userDoc: null
    };
  }

  const [userDoc, claimDoc, adminDoc] = await Promise.all([
    db.collection(MONGO_COLLECTIONS.USERS).findOne({ $or: [{ _docId: authUser.uid }, { uid: authUser.uid }] }),
    db.collection(EXTRA_COLLECTIONS.SYSTEM_SETTINGS).findOne({ _docId: "adminClaim" }),
    db.collection(EXTRA_COLLECTIONS.ADMINS).findOne({ $or: [{ _docId: authUser.uid }, { uid: authUser.uid }] })
  ]);

  const isBootstrappedEmail =
    Boolean(authUser.emailVerified) &&
    String(authUser.email || "").trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const isClaimedAdmin = Boolean(claimDoc?.adminUid && claimDoc.adminUid === authUser.uid);
  const isAdminsDoc = Boolean(adminDoc);
  const isAdmin = isBootstrappedEmail || isClaimedAdmin || isAdminsDoc || userDoc?.accountRole === "admin";
  const accountRole = isAdmin ? "admin" : userDoc?.accountRole || "customer";
  const isSuspended = !isAdmin && userDoc?.accountStatus === "suspended";
  const isApprovedPartner =
    !isSuspended &&
    (accountRole === "restaurant" || accountRole === "delivery_partner") &&
    userDoc?.partnerApprovalStatus === "approved";

  return {
    uid: authUser.uid,
    email: authUser.email || "",
    emailVerified: Boolean(authUser.emailVerified),
    isAdmin,
    accountRole,
    isApprovedPartner,
    isSuspended,
    userDoc: userDoc || null
  };
}

async function getOwnedRestaurantIds(db, uid) {
  if (!uid) return new Set();
  const docs = await db
    .collection(MONGO_COLLECTIONS.RESTAURANTS)
    .find({ $or: [{ ownerId: uid }, { accountUid: uid }] }, { projection: { _docId: 1, id: 1 } })
    .toArray();
  const set = new Set();
  for (const d of docs) {
    const id = extractDocId(d, "id");
    if (id) set.add(id);
  }
  return set;
}

function canReadSingleDoc(resolved, doc, caller, ownedRestaurantIds) {
  if (resolved.publicRead) return true;
  if (!caller.uid) return false;
  if (caller.isAdmin) return true;
  const docId = extractDocId(doc, resolved.idField);

  switch (resolved.collectionKey) {
    case "system":
      return docId === "adminClaim" || docId === "commissionConfig" || docId === "platformSettings";
    case "admins":
      return docId === caller.uid;
    case "users":
      return docId === caller.uid;
    case "addresses":
    case "chatMessages":
      return resolved.parentId === caller.uid;
    case "coupons":
      return true;
    case "deliveryPartners":
      return (
        docId === caller.uid ||
        (caller.isApprovedPartner && (caller.accountRole === "restaurant" || caller.accountRole === "delivery_partner"))
      );
    case "orders": {
      if (doc.userId === caller.uid) return true;
      if (doc.riderUid === caller.uid || doc.pendingOfferRiderUid === caller.uid) return true;
      if (
        caller.accountRole === "restaurant" &&
        caller.isApprovedPartner &&
        (doc.restaurantOwnerId === caller.uid || ownedRestaurantIds.has(doc.restaurantId))
      ) {
        return true;
      }
      if (
        caller.accountRole === "delivery_partner" &&
        caller.isApprovedPartner &&
        [
          "confirmed",
          "finding_partner",
          "partner_assigned",
          "partner_reached",
          "preparing",
          "ready_for_pickup",
          "picked_up",
          "out_for_delivery"
        ].includes(doc.status)
      ) {
        return true;
      }
      return false;
    }
    case "assignmentLogs":
      return caller.isApprovedPartner || doc.actorUid === caller.uid || doc.riderUid === caller.uid;
    case "paymentDistributions":
      return (
        doc.customerUid === caller.uid ||
        (caller.accountRole === "restaurant" && caller.isApprovedPartner && doc.restaurantOwnerId === caller.uid) ||
        (caller.accountRole === "delivery_partner" && caller.isApprovedPartner && (!doc.riderUid || doc.riderUid === caller.uid))
      );
    case "paymentTransactions":
      return (
        doc.customerUid === caller.uid ||
        (caller.accountRole === "restaurant" &&
          caller.isApprovedPartner &&
          doc.recipientScope === `restaurant:${caller.uid}`) ||
        (caller.accountRole === "delivery_partner" &&
          caller.isApprovedPartner &&
          (doc.recipientScope === `delivery:${caller.uid}` ||
            (doc.recipientType === "delivery_partner" && !doc.recipientUid)))
      );
    case "notifications":
      return (
        doc.recipientUid === caller.uid ||
        (caller.isApprovedPartner &&
          doc.recipientRole === caller.accountRole &&
          (!doc.recipientUid || doc.recipientUid === caller.uid))
      );
    case "supportTickets":
      return doc.userId === caller.uid;
    case "accountActivityLogs":
      return doc.targetUid === caller.uid;
    default:
      return false;
  }
}

async function authorizeQueryAccess(db, resolved, _filters, caller) {
  if (resolved.publicRead) {
    return { extraFilter: null };
  }
  if (!caller.uid) {
    const err = new Error("Authentication required.");
    err.statusCode = 401;
    throw err;
  }
  if (caller.isAdmin) {
    return { extraFilter: null };
  }

  switch (resolved.collectionKey) {
    case "users":
      return { extraFilter: { $or: [{ _docId: caller.uid }, { uid: caller.uid }] } };
    case "addresses":
    case "chatMessages":
      if (resolved.parentId !== caller.uid) {
        const err = new Error("Forbidden: cannot access another user's private records.");
        err.statusCode = 403;
        throw err;
      }
      return { extraFilter: null };
    case "coupons":
      return { extraFilter: { isActive: true } };
    case "deliveryPartners":
      if (caller.isApprovedPartner && (caller.accountRole === "restaurant" || caller.accountRole === "delivery_partner")) {
        return { extraFilter: null };
      }
      return { extraFilter: { $or: [{ _docId: caller.uid }, { uid: caller.uid }] } };
    case "orders": {
      if (caller.accountRole === "restaurant" && caller.isApprovedPartner) {
        const ownedIds = Array.from(await getOwnedRestaurantIds(db, caller.uid));
        return {
          extraFilter: {
            $or: [
              { userId: caller.uid },
              { restaurantOwnerId: caller.uid },
              ...(ownedIds.length > 0 ? [{ restaurantId: { $in: ownedIds } }] : [])
            ]
          }
        };
      }
      if (caller.accountRole === "delivery_partner" && caller.isApprovedPartner) {
        return {
          extraFilter: {
            $or: [
              { userId: caller.uid },
              { riderUid: caller.uid },
              { pendingOfferRiderUid: caller.uid },
              {
                status: {
                  $in: [
                    "confirmed",
                    "finding_partner",
                    "partner_assigned",
                    "partner_reached",
                    "preparing",
                    "ready_for_pickup",
                    "picked_up",
                    "out_for_delivery"
                  ]
                }
              }
            ]
          }
        };
      }
      return { extraFilter: { userId: caller.uid } };
    }
    case "assignmentLogs": {
      const orderDoc = await db
        .collection(MONGO_COLLECTIONS.ORDERS)
        .findOne({ $or: [{ _docId: resolved.parentId }, { orderId: resolved.parentId }] });
      const ownedIds = caller.accountRole === "restaurant" ? await getOwnedRestaurantIds(db, caller.uid) : new Set();
      const allowed =
        caller.accountRole === "delivery_partner" ||
        (orderDoc &&
          (orderDoc.userId === caller.uid ||
            orderDoc.restaurantOwnerId === caller.uid ||
            orderDoc.riderUid === caller.uid ||
            ownedIds.has(orderDoc.restaurantId)));
      if (!allowed) {
        const err = new Error("Forbidden: cannot read assignment logs for this order.");
        err.statusCode = 403;
        throw err;
      }
      return { extraFilter: null };
    }
    case "paymentDistributions": {
      if (caller.accountRole === "restaurant" && caller.isApprovedPartner) {
        return { extraFilter: { $or: [{ customerUid: caller.uid }, { restaurantOwnerId: caller.uid }] } };
      }
      if (caller.accountRole === "delivery_partner" && caller.isApprovedPartner) {
        return { extraFilter: { $or: [{ customerUid: caller.uid }, { riderUid: caller.uid }] } };
      }
      return { extraFilter: { customerUid: caller.uid } };
    }
    case "paymentTransactions": {
      if (caller.accountRole === "restaurant" && caller.isApprovedPartner) {
        return {
          extraFilter: {
            $or: [{ customerUid: caller.uid }, { recipientScope: `restaurant:${caller.uid}` }]
          }
        };
      }
      if (caller.accountRole === "delivery_partner" && caller.isApprovedPartner) {
        return {
          extraFilter: {
            $or: [{ customerUid: caller.uid }, { recipientScope: `delivery:${caller.uid}` }]
          }
        };
      }
      return { extraFilter: { customerUid: caller.uid } };
    }
    case "notifications": {
      const ors = [{ recipientUid: caller.uid }];
      if (caller.isApprovedPartner && (caller.accountRole === "restaurant" || caller.accountRole === "delivery_partner")) {
        ors.push({
          recipientRole: caller.accountRole,
          $or: [{ recipientUid: { $exists: false } }, { recipientUid: "" }, { recipientUid: caller.uid }]
        });
      }
      return { extraFilter: { $or: ors } };
    }
    case "supportTickets":
      return { extraFilter: { userId: caller.uid } };
    case "accountActivityLogs":
      return { extraFilter: { targetUid: caller.uid } };
    case "admins":
      return { extraFilter: { $or: [{ _docId: caller.uid }, { uid: caller.uid }] } };
    default: {
      const err = new Error("Forbidden query.");
      err.statusCode = 403;
      throw err;
    }
  }
}

export async function authorizeWriteOperation(db, { resolved, docId, op, payload, existingDoc, caller }) {
  if (!caller.uid) {
    const err = new Error("Authentication required for database writes.");
    err.statusCode = 401;
    throw err;
  }
  if (caller.isSuspended && !caller.isAdmin) {
    const err = new Error("Your account is suspended and cannot perform updates.");
    err.statusCode = 403;
    throw err;
  }

  if (caller.isAdmin) {
    return true;
  }

  switch (resolved.collectionKey) {
    case "system": {
      if (
        docId === "adminClaim" &&
        op === "set" &&
        !existingDoc &&
        caller.emailVerified &&
        caller.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        payload?.adminUid === caller.uid
      ) {
        return true;
      }
      const err = new Error("Only Cravix Admin can modify system configuration.");
      err.statusCode = 403;
      throw err;
    }

    case "users": {
      if (docId !== caller.uid || op === "delete") {
        const err = new Error("Forbidden: cannot modify another user's profile.");
        err.statusCode = 403;
        throw err;
      }
      if (payload?.accountRole === "admin") {
        const err = new Error("Forbidden: cannot self-assign admin role.");
        err.statusCode = 403;
        throw err;
      }
      if (!existingDoc && payload?.accountRole && payload.accountRole !== "customer" && payload.partnerApprovalStatus === "approved") {
        const err = new Error("Partner approval requires Cravix Admin verification.");
        err.statusCode = 403;
        throw err;
      }
      if (existingDoc) {
        if ("accountStatus" in payload && payload.accountStatus !== existingDoc.accountStatus) {
          const err = new Error("Forbidden: cannot modify accountStatus.");
          err.statusCode = 403;
          throw err;
        }
        if (
          "partnerApprovalStatus" in payload &&
          existingDoc.partnerApprovalStatus &&
          payload.partnerApprovalStatus !== existingDoc.partnerApprovalStatus
        ) {
          const err = new Error("Forbidden: cannot self-approve partner status.");
          err.statusCode = 403;
          throw err;
        }
      }
      return true;
    }

    case "addresses":
    case "chatMessages": {
      if (resolved.parentId !== caller.uid) {
        const err = new Error("Forbidden: cannot modify another user's private items.");
        err.statusCode = 403;
        throw err;
      }
      return true;
    }

    case "restaurants": {
      if (!caller.isApprovedPartner || caller.accountRole !== "restaurant") {
        const err = new Error("Only approved restaurant partners or Admin can modify restaurants.");
        err.statusCode = 403;
        throw err;
      }
      if (op === "set" && !existingDoc) {
        if (payload?.ownerId !== caller.uid) {
          const err = new Error("New restaurant ownerId must match your account.");
          err.statusCode = 403;
          throw err;
        }
        return true;
      }
      if (existingDoc && existingDoc.ownerId === caller.uid) {
        if ("ownerId" in payload && payload.ownerId !== existingDoc.ownerId) {
          const err = new Error("Cannot reassign restaurant ownership.");
          err.statusCode = 403;
          throw err;
        }
        return true;
      }
      const err = new Error("Forbidden: you do not own this restaurant.");
      err.statusCode = 403;
      throw err;
    }

    case "menuItems": {
      if (!caller.isApprovedPartner || caller.accountRole !== "restaurant") {
        const err = new Error("Only approved restaurant partners or Admin can modify menu items.");
        err.statusCode = 403;
        throw err;
      }
      const parentRest = await db
        .collection(MONGO_COLLECTIONS.RESTAURANTS)
        .findOne({ $or: [{ _docId: resolved.parentId }, { id: resolved.parentId }] });
      if (!parentRest || parentRest.ownerId !== caller.uid) {
        const err = new Error("Forbidden: you do not own this restaurant's menu.");
        err.statusCode = 403;
        throw err;
      }
      return true;
    }

    case "reviews": {
      if (docId !== caller.uid) {
        const err = new Error("Forbidden: you can only manage your own review.");
        err.statusCode = 403;
        throw err;
      }
      return true;
    }

    case "coupons": {
      if (
        op === "update" &&
        existingDoc &&
        existingDoc.isActive === true &&
        payload?.usedCount?.__op === "increment" &&
        Number(payload.usedCount.amount) === 1
      ) {
        const limit = Number(existingDoc.usageLimit || 0);
        const used = Number(existingDoc.usedCount || 0);
        if (limit === 0 || used < limit) {
          return true;
        }
      }
      const err = new Error("Only Cravix Admin can manage promo coupons.");
      err.statusCode = 403;
      throw err;
    }

    case "deliveryPartners": {
      if (caller.isApprovedPartner && caller.accountRole === "delivery_partner" && docId === caller.uid && op !== "delete") {
        return true;
      }
      const err = new Error("Forbidden: only the delivery partner or Admin can update rider status.");
      err.statusCode = 403;
      throw err;
    }

    case "orders": {
      if (op === "delete") {
        const err = new Error("Orders cannot be deleted.");
        err.statusCode = 403;
        throw err;
      }
      if (op === "set" && !existingDoc) {
        if (payload?.userId === caller.uid && payload?.status === "placed") {
          return true;
        }
        const err = new Error("Order creation requires matching userId and placed status.");
        err.statusCode = 403;
        throw err;
      }
      if (!existingDoc) {
        const err = new Error("Order not found.");
        err.statusCode = 404;
        throw err;
      }
      if (existingDoc.userId === caller.uid) {
        if (existingDoc.status === "placed" && payload?.status === "cancelled") return true;
        if (existingDoc.status === "delivered" && "rating" in (payload || {})) return true;
        if (!existingDoc.distributionId && payload?.distributionId === docId) return true;
      }
      if (caller.accountRole === "restaurant" && caller.isApprovedPartner) {
        const ownedIds = await getOwnedRestaurantIds(db, caller.uid);
        if (existingDoc.restaurantOwnerId === caller.uid || ownedIds.has(existingDoc.restaurantId)) {
          return true;
        }
      }
      if (caller.accountRole === "delivery_partner" && caller.isApprovedPartner) {
        const canClaimOrUpdate =
          existingDoc.riderUid === caller.uid ||
          existingDoc.pendingOfferRiderUid === caller.uid ||
          (!existingDoc.riderUid &&
            ["confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(existingDoc.status));
        if (canClaimOrUpdate) {
          return true;
        }
      }
      const err = new Error("Forbidden: you are not authorized to update this order.");
      err.statusCode = 403;
      throw err;
    }

    case "assignmentLogs": {
      if (op === "set" && !existingDoc && (caller.isApprovedPartner || payload?.actorUid === caller.uid)) {
        return true;
      }
      const err = new Error("Forbidden: assignment log write not permitted.");
      err.statusCode = 403;
      throw err;
    }

    case "paymentDistributions": {
      if (op === "delete") {
        const err = new Error("Payment distributions cannot be deleted.");
        err.statusCode = 403;
        throw err;
      }
      if (!existingDoc && op === "set") {
        if (payload?.customerUid === caller.uid || (caller.accountRole === "delivery_partner" && caller.isApprovedPartner && payload?.riderUid === caller.uid)) {
          return true;
        }
      }
      if (existingDoc && op === "update") {
        if (
          caller.accountRole === "delivery_partner" &&
          caller.isApprovedPartner &&
          (!existingDoc.riderUid || existingDoc.riderUid === caller.uid) &&
          payload?.riderUid === caller.uid
        ) {
          return true;
        }
        if (
          payload?.restaurantSettlementStatus === "voided" &&
          (existingDoc.customerUid === caller.uid ||
            (caller.accountRole === "restaurant" && caller.isApprovedPartner && existingDoc.restaurantOwnerId === caller.uid))
        ) {
          return true;
        }
      }
      const err = new Error("Forbidden: payment distribution update not permitted.");
      err.statusCode = 403;
      throw err;
    }

    case "paymentTransactions": {
      if (op === "delete") {
        const err = new Error("Payment ledger entries cannot be deleted.");
        err.statusCode = 403;
        throw err;
      }
      if (!existingDoc && op === "set") {
        if (
          payload?.customerUid === caller.uid ||
          (caller.accountRole === "delivery_partner" && caller.isApprovedPartner)
        ) {
          return true;
        }
      }
      if (existingDoc && op === "update") {
        if (
          caller.accountRole === "delivery_partner" &&
          caller.isApprovedPartner &&
          existingDoc.recipientType === "delivery_partner" &&
          (!existingDoc.recipientUid || existingDoc.recipientUid === caller.uid) &&
          payload?.recipientUid === caller.uid
        ) {
          return true;
        }
        if (
          payload?.settlementStatus === "voided" &&
          (existingDoc.customerUid === caller.uid ||
            (caller.accountRole === "restaurant" && caller.isApprovedPartner && existingDoc.restaurantOwnerId === caller.uid))
        ) {
          return true;
        }
      }
      const err = new Error("Forbidden: payment transaction update not permitted.");
      err.statusCode = 403;
      throw err;
    }

    case "notifications": {
      if (op === "set" && !existingDoc && payload?.actorUid === caller.uid) return true;
      if (op === "update" && existingDoc) {
        const onlyIsRead = Object.keys(payload || {}).every((k) => k === "isRead");
        if (
          onlyIsRead &&
          (existingDoc.recipientUid === caller.uid ||
            (caller.isApprovedPartner &&
              existingDoc.recipientRole === caller.accountRole &&
              (!existingDoc.recipientUid || existingDoc.recipientUid === caller.uid)))
        ) {
          return true;
        }
      }
      const err = new Error("Forbidden: notification action not permitted.");
      err.statusCode = 403;
      throw err;
    }

    case "supportTickets": {
      if (op === "set" && !existingDoc && payload?.userId === caller.uid) return true;
      if (op === "update" && existingDoc?.userId === caller.uid && payload?.status === "closed") return true;
      const err = new Error("Forbidden: support ticket update not permitted.");
      err.statusCode = 403;
      throw err;
    }

    case "accountActivityLogs": {
      if (
        op === "set" &&
        !existingDoc &&
        payload?.actionType === "first_login_password_changed" &&
        payload?.targetUid === caller.uid
      ) {
        return true;
      }
      const err = new Error("Forbidden: activity log write not permitted.");
      err.statusCode = 403;
      throw err;
    }

    default: {
      const err = new Error("Forbidden write operation.");
      err.statusCode = 403;
      throw err;
    }
  }
}

export async function getSingleDocument({ path, authUser }) {
  const db = await requireMongoDb();
  const resolved = resolveCollectionPath(path, { expectDoc: true });
  if (resolved.collectionKey === "restaurants" || resolved.collectionKey === "menuItems") {
    await ensureCatalogSeededInMongo(db);
  }
  const caller = await resolveCallerContext(db, authUser);
  if (!resolved.publicRead && !caller.uid) {
    const err = new Error("Authentication required.");
    err.statusCode = 401;
    throw err;
  }

  const col = db.collection(resolved.mongoCollection);
  const existing = await col.findOne(buildDocFilter(resolved, resolved.docId));
  if (!existing) {
    return { exists: false, id: resolved.docId, data: null };
  }

  const ownedIds = caller.accountRole === "restaurant" && !caller.isAdmin
    ? await getOwnedRestaurantIds(db, caller.uid)
    : new Set();
  if (!canReadSingleDoc(resolved, existing, caller, ownedIds)) {
    const err = new Error("Forbidden: insufficient permissions to read document.");
    err.statusCode = 403;
    throw err;
  }

  const clean = sanitizeDocForClient(existing, resolved);
  return { exists: true, id: clean.id, data: clean.data };
}

export async function queryCollectionDocuments({ path, filters = [], orderBys = [], limitCount = 0, authUser }) {
  const db = await requireMongoDb();
  const resolved = resolveCollectionPath(path, { expectDoc: false });
  if (
    resolved.collectionKey === "restaurants" ||
    resolved.collectionKey === "menuItems" ||
    resolved.collectionKey === "coupons"
  ) {
    await ensureCatalogSeededInMongo(db);
  }

  const caller = await resolveCallerContext(db, authUser);
  const { extraFilter } = await authorizeQueryAccess(db, resolved, filters, caller);

  const andConditions = [];
  if (Object.keys(resolved.parentScope).length > 0) {
    andConditions.push(resolved.parentScope);
  }
  if (extraFilter) {
    andConditions.push(extraFilter);
  }

  if (Array.isArray(filters)) {
    for (const f of filters.slice(0, 12)) {
      const field = String(f?.field || "").trim();
      const op = String(f?.op || "==");
      if (!SAFE_FIELD_REGEX.test(field) || field.startsWith("_")) {
        continue;
      }
      if (op === "==") {
        if (f.value !== undefined && typeof f.value !== "object") {
          andConditions.push({ [field]: f.value });
        }
      } else if (op === "in" && Array.isArray(f.value)) {
        const safeVals = f.value.slice(0, 30).filter((v) => v !== undefined && typeof v !== "object");
        andConditions.push({ [field]: { $in: safeVals } });
      }
    }
  }

  const mongoQuery = andConditions.length > 0 ? { $and: andConditions } : {};
  let cursor = db.collection(resolved.mongoCollection).find(mongoQuery);

  if (Array.isArray(orderBys) && orderBys.length > 0) {
    const sortSpec = {};
    for (const o of orderBys.slice(0, 5)) {
      const field = String(o?.field || "").trim();
      if (!SAFE_FIELD_REGEX.test(field)) continue;
      sortSpec[field] = o.dir === "desc" ? -1 : 1;
    }
    if (Object.keys(sortSpec).length > 0) {
      cursor = cursor.sort(sortSpec);
    }
  }

  const safeLimit = Number(limitCount);
  if (Number.isFinite(safeLimit) && safeLimit > 0 && safeLimit <= 2000) {
    cursor = cursor.limit(Math.round(safeLimit));
  }

  const rawDocs = await cursor.toArray();
  const docs = rawDocs.map((d) => sanitizeDocForClient(d, resolved));
  return { docs };
}

export async function executeWriteOperations({ operations = [], preconditions = [], authUser }) {
  const db = await requireMongoDb();
  const caller = await resolveCallerContext(db, authUser);
  if (!caller.uid) {
    const err = new Error("Authentication required.");
    err.statusCode = 401;
    throw err;
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    return { ok: true, count: 0 };
  }
  if (operations.length > 350) {
    const err = new Error("Batch exceeds maximum 350 operations.");
    err.statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();

  // Check optimistic preconditions from runTransaction reads if provided
  if (Array.isArray(preconditions) && preconditions.length > 0) {
    for (const pre of preconditions) {
      if (!pre?.path) continue;
      const preRes = resolveCollectionPath(pre.path, { expectDoc: true });
      const curDoc = await db.collection(preRes.mongoCollection).findOne(buildDocFilter(preRes, preRes.docId));
      const curExists = Boolean(curDoc);
      if (pre.exists !== undefined && curExists !== Boolean(pre.exists)) {
        const conflict = new Error("Transaction conflict: document state changed. Please retry.");
        conflict.statusCode = 409;
        throw conflict;
      }
      if (curDoc && pre.expectedFields && typeof pre.expectedFields === "object") {
        for (const [k, expectedVal] of Object.entries(pre.expectedFields)) {
          const actualVal = curDoc[k] ?? "";
          if (actualVal !== (expectedVal ?? "")) {
            const conflict = new Error("Transaction conflict: record was already updated by another user.");
            conflict.statusCode = 409;
            throw conflict;
          }
        }
      }
    }
  }

  const resolvedOps = [];
  for (const item of operations) {
    const opType = String(item?.op || "").trim();
    if (!["set", "update", "delete"].includes(opType)) {
      const err = new Error(`Unsupported write operation "${opType}".`);
      err.statusCode = 400;
      throw err;
    }
    const resolved = resolveCollectionPath(item.path, { expectDoc: true });
    const filter = buildDocFilter(resolved, resolved.docId);
    const col = db.collection(resolved.mongoCollection);
    const existingDoc = await col.findOne(filter);

    if (opType === "update" && !existingDoc) {
      const err = new Error(`Document not found at "${item.path}".`);
      err.statusCode = 404;
      throw err;
    }

    await authorizeWriteOperation(db, {
      resolved,
      docId: resolved.docId,
      op: opType,
      payload: item.data || {},
      existingDoc,
      caller
    });

    resolvedOps.push({
      opType,
      path: item.path,
      resolved,
      filter,
      existingDoc,
      data: item.data || {},
      merge: Boolean(item.merge)
    });
  }

  const emitted = [];
  for (const entry of resolvedOps) {
    const { opType, path, resolved, filter, existingDoc, data, merge } = entry;
    const col = db.collection(resolved.mongoCollection);

    if (opType === "delete") {
      await col.deleteOne(filter);
    } else if (opType === "update") {
      const updateOps = buildUpdateOperators(data, nowIso);
      await col.updateOne(filter, updateOps);
    } else if (opType === "set") {
      if (merge && existingDoc) {
        const updateOps = buildUpdateOperators(data, nowIso);
        await col.updateOne(filter, updateOps);
      } else {
        const fullDoc = buildFullSetDocument(resolved, resolved.docId, data, nowIso);
        if (!fullDoc.createdAt) {
          fullDoc.createdAt = existingDoc?.createdAt || nowIso;
        }
        fullDoc.mongoCreatedAt = existingDoc?.mongoCreatedAt || nowIso;
        await col.replaceOne(filter, fullDoc, { upsert: true });
      }
    }

    emitted.push({
      collectionKey: resolved.collectionKey,
      docId: resolved.docId,
      path,
      op: opType
    });
  }

  for (const ev of emitted) {
    emitDbChange(ev);
  }

  return { ok: true, count: resolvedOps.length };
}
