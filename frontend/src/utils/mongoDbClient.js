import { onIdTokenChanged } from "firebase/auth";

const TIMESTAMP_FIELD_NAMES = new Set([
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

const SUBCOLLECTION_KEY_MAP = {
  "restaurants:menuItems": "menuItems",
  "restaurants:reviews": "reviews",
  "orders:assignmentLogs": "assignmentLogs",
  "users:addresses": "addresses",
  "users:chatMessages": "chatMessages"
};

export class MongoTimestamp {
  constructor(seconds, nanoseconds = 0) {
    this.seconds = Math.floor(Number(seconds) || 0);
    this.nanoseconds = Math.floor(Number(nanoseconds) || 0);
  }

  toDate() {
    return new Date(this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6));
  }

  toMillis() {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }

  toISOString() {
    return this.toDate().toISOString();
  }

  toJSON() {
    return this.toISOString();
  }

  valueOf() {
    return this.toMillis();
  }

  static now() {
    return MongoTimestamp.fromMillis(Date.now());
  }

  static fromDate(date) {
    const ms = date instanceof Date ? date.getTime() : Date.now();
    return MongoTimestamp.fromMillis(ms);
  }

  static fromMillis(ms) {
    const safeMs = Number.isFinite(ms) ? ms : Date.now();
    const seconds = Math.floor(safeMs / 1000);
    const nanoseconds = Math.max(0, Math.floor((safeMs - seconds * 1000) * 1e6));
    return new MongoTimestamp(seconds, nanoseconds);
  }
}

export const Timestamp = MongoTimestamp;

export function serverTimestamp() {
  return { __op: "serverTimestamp" };
}

export function increment(amount) {
  const num = Number(amount);
  return { __op: "increment", amount: Number.isFinite(num) ? num : 0 };
}

export function deleteField() {
  return { __op: "deleteField" };
}

export const mongoDb = Object.freeze({
  __isMongoPrimaryDb: true,
  type: "mongodb-primary"
});

let registeredAuth = null;
let authUnsub = null;
let currentAuthToken = "";
let authUserUid = "";

const subscriptions = new Set();
let sseAbortController = null;
let sseReconnectTimer = null;
let sseReconnectAttempt = 0;
let sseConnecting = false;
let sseConnected = false;

function getCollectionKeyFromPath(pathStr) {
  const parts = String(pathStr || "")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 1 || parts.length === 2) {
    return parts[0] || "";
  }
  if (parts.length === 3 || parts.length === 4) {
    const mapped = SUBCOLLECTION_KEY_MAP[`${parts[0]}:${parts[2]}`];
    return mapped || parts[2] || "";
  }
  return "";
}

function normalizePathSegments(base, segments) {
  const raw = [];
  if (base && typeof base === "object" && typeof base.path === "string" && !base.__isMongoPrimaryDb) {
    raw.push(base.path);
  }
  for (const seg of segments) {
    if (typeof seg === "string" && seg.trim()) {
      raw.push(seg.trim());
    }
  }
  return raw
    .join("/")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("/");
}

function serializeValue(val) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (val instanceof MongoTimestamp) {
    return { __op: "timestamp", iso: val.toISOString() };
  }
  if (val instanceof Date) {
    return { __op: "timestamp", iso: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return val.map((item) => serializeValue(item)).filter((item) => item !== undefined);
  }
  if (typeof val === "object") {
    if (val.__op === "serverTimestamp" || val.__op === "increment" || val.__op === "deleteField" || val.__op === "timestamp") {
      return val;
    }
    if (typeof val.toDate === "function") {
      try {
        return { __op: "timestamp", iso: val.toDate().toISOString() };
      } catch {
      }
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      const sv = serializeValue(v);
      if (sv !== undefined) {
        out[k] = sv;
      }
    }
    return out;
  }
  return val;
}

function hydrateValue(val, keyName = "") {
  if (val === null || val === undefined) return val;
  if (typeof val === "string" && TIMESTAMP_FIELD_NAMES.has(keyName)) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      return MongoTimestamp.fromDate(parsed);
    }
  }
  if (Array.isArray(val)) {
    return val.map((item) => hydrateValue(item, ""));
  }
  if (typeof val === "object") {
    if (val.__op === "timestamp" && typeof val.iso === "string") {
      const parsed = new Date(val.iso);
      if (!Number.isNaN(parsed.getTime())) {
        return MongoTimestamp.fromDate(parsed);
      }
    }
    if (typeof val.seconds === "number" && typeof val.nanoseconds === "number" && typeof val.toDate !== "function") {
      return new MongoTimestamp(val.seconds, val.nanoseconds);
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = hydrateValue(v, k);
    }
    return out;
  }
  return val;
}

function hydrateDocumentData(raw) {
  if (!raw || typeof raw !== "object") return {};
  return hydrateValue(raw, "");
}

class MongoDocSnapshot {
  constructor(id, rawData, ref, exists) {
    this.id = id || "";
    this.ref = ref;
    this._exists = Boolean(exists && rawData);
    this._data = this._exists ? hydrateDocumentData(rawData) : undefined;
  }

  exists() {
    return this._exists;
  }

  data() {
    return this._data;
  }
}

class MongoQuerySnapshot {
  constructor(docs = []) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }

  forEach(cb) {
    for (const d of this.docs) {
      cb(d);
    }
  }
}

async function resolveBearerToken(forceRefresh = false) {
  const user = registeredAuth?.currentUser;
  if (!user) {
    currentAuthToken = "";
    authUserUid = "";
    return "";
  }
  try {
    const token = await user.getIdToken(forceRefresh);
    currentAuthToken = token || "";
    authUserUid = user.uid || "";
    return currentAuthToken;
  } catch {
    return currentAuthToken || "";
  }
}

async function apiDbRequest(endpoint, body) {
  const token = await resolveBearerToken(false);
  const headers = {
    "Content-Type": "application/json"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body || {})
  });
  const parsed = await res.json().catch(() => null);
  if (!res.ok) {
    const message = parsed?.error || `Database request failed (${res.status}).`;
    const err = new Error(message);
    err.statusCode = res.status;
    if (res.status === 403) {
      err.code = "permission-denied";
    } else if (res.status === 401) {
      err.code = "unauthenticated";
    } else if (res.status === 404) {
      err.code = "not-found";
    } else if (res.status === 409) {
      err.code = "aborted";
    } else if (res.status === 503) {
      err.code = "unavailable";
    }
    throw err;
  }
  return parsed || {};
}

function scheduleSubscriberRefresh(sub, delayMs = 35) {
  if (!sub || sub.closed) return;
  if (sub.pendingTimer) {
    clearTimeout(sub.pendingTimer);
  }
  sub.pendingTimer = setTimeout(() => {
    sub.pendingTimer = null;
    if (!sub.closed) {
      void sub.refresh();
    }
  }, delayMs);
}

function notifyLocalChanges(affectedCollectionKeys, affectedPaths = []) {
  if (subscriptions.size === 0) return;
  const keySet = new Set(affectedCollectionKeys.filter(Boolean));
  const pathSet = new Set(affectedPaths.filter(Boolean));
  for (const sub of subscriptions) {
    if (sub.closed) continue;
    if (keySet.has(sub.collectionKey) || pathSet.has(sub.path)) {
      scheduleSubscriberRefresh(sub, 20);
    }
  }
}

function handleSseEvent(eventName, rawData) {
  if (eventName === "change" && rawData) {
    try {
      const ev = JSON.parse(rawData);
      const colKey = ev.collectionKey || "";
      const evPath = ev.path || "";
      for (const sub of subscriptions) {
        if (sub.closed) continue;
        if (sub.collectionKey === colKey || (evPath && sub.path === evPath)) {
          scheduleSubscriberRefresh(sub, 35);
        }
      }
    } catch {
    }
  }
}

function disconnectSseStream() {
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseAbortController) {
    try {
      sseAbortController.abort();
    } catch {
    }
    sseAbortController = null;
  }
  sseConnecting = false;
  sseConnected = false;
}

function scheduleSseReconnect() {
  if (typeof window === "undefined") return;
  if (subscriptions.size === 0 || sseReconnectTimer || sseConnecting) return;
  const delay = Math.min(10000, 1000 * Math.pow(2, Math.min(sseReconnectAttempt, 3)));
  sseReconnectAttempt += 1;
  sseReconnectTimer = setTimeout(() => {
    sseReconnectTimer = null;
    if (subscriptions.size > 0) {
      void ensureSseConnected(true);
    }
  }, delay);
}

async function ensureSseConnected(refreshOnOpen = false) {
  if (typeof window === "undefined" || subscriptions.size === 0) return;
  if (sseConnected || sseConnecting) return;
  sseConnecting = true;
  const controller = new AbortController();
  sseAbortController = controller;

  try {
    const token = await resolveBearerToken(false);
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch("/api/db/stream", {
      method: "GET",
      headers,
      signal: controller.signal
    });
    if (!res.ok || !res.body) {
      throw new Error(`Stream unavailable (${res.status})`);
    }

    sseConnected = true;
    sseConnecting = false;
    sseReconnectAttempt = 0;

    if (refreshOnOpen) {
      for (const sub of subscriptions) {
        scheduleSubscriberRefresh(sub, 40);
      }
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let currentEvent = "message";
    let dataLines = [];

    while (!controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line === "") {
          if (dataLines.length > 0) {
            handleSseEvent(currentEvent, dataLines.join("\n"));
          }
          currentEvent = "message";
          dataLines = [];
        } else if (line.startsWith(":")) {
          // Heartbeat comment
        } else if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim() || "message";
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      console.warn("Cravix live stream reconnecting:", err instanceof Error ? err.message : err);
    }
  } finally {
    if (sseAbortController === controller) {
      sseAbortController = null;
    }
    sseConnecting = false;
    sseConnected = false;
    if (!controller.signal.aborted && subscriptions.size > 0) {
      scheduleSseReconnect();
    }
  }
}

export function registerDbAuth(firebaseAuth) {
  if (!firebaseAuth || registeredAuth === firebaseAuth) return;
  registeredAuth = firebaseAuth;
  if (authUnsub) {
    try {
      authUnsub();
    } catch {
    }
  }
  authUnsub = onIdTokenChanged(firebaseAuth, async (nextUser) => {
    const nextUid = nextUser?.uid || "";
    const nextToken = nextUser ? await nextUser.getIdToken().catch(() => "") : "";
    const authChanged = nextUid !== authUserUid || (Boolean(nextToken) && nextToken !== currentAuthToken);
    authUserUid = nextUid;
    currentAuthToken = nextToken || "";
    if (authChanged && subscriptions.size > 0) {
      disconnectSseStream();
      void ensureSseConnected(true);
    }
  });
}

export function collection(dbOrParent, ...segments) {
  const path = normalizePathSegments(dbOrParent, segments);
  const parts = path.split("/").filter(Boolean);
  return {
    __type: "collectionRef",
    path,
    id: parts[parts.length - 1] || "",
    collectionKey: getCollectionKeyFromPath(path)
  };
}

export function doc(dbOrColRef, ...segments) {
  const path = normalizePathSegments(dbOrColRef, segments);
  const parts = path.split("/").filter(Boolean);
  return {
    __type: "docRef",
    path,
    id: parts[parts.length - 1] || "",
    parentPath: parts.slice(0, -1).join("/"),
    collectionKey: getCollectionKeyFromPath(path)
  };
}

export function where(field, op, value) {
  return { __type: "where", field, op, value };
}

export function orderBy(field, dir = "asc") {
  return { __type: "orderBy", field, dir: dir === "desc" ? "desc" : "asc" };
}

export function limit(count) {
  return { __type: "limit", count: Number(count) || 0 };
}

export function query(targetRef, ...constraints) {
  const baseFilters = Array.isArray(targetRef?.filters) ? [...targetRef.filters] : [];
  const baseOrderBys = Array.isArray(targetRef?.orderBys) ? [...targetRef.orderBys] : [];
  let limitCount = targetRef?.limitCount || 0;

  for (const c of constraints) {
    if (!c || typeof c !== "object") continue;
    if (c.__type === "where") {
      baseFilters.push({ field: c.field, op: c.op, value: c.value });
    } else if (c.__type === "orderBy") {
      baseOrderBys.push({ field: c.field, dir: c.dir });
    } else if (c.__type === "limit") {
      limitCount = c.count;
    }
  }

  return {
    __type: "queryRef",
    path: targetRef.path,
    collectionKey: targetRef.collectionKey || getCollectionKeyFromPath(targetRef.path),
    filters: baseFilters,
    orderBys: baseOrderBys,
    limitCount
  };
}

export async function getDoc(docRef) {
  if (!docRef?.path) {
    throw new Error("Invalid document reference passed to getDoc.");
  }
  const res = await apiDbRequest("/api/db/doc/get", { path: docRef.path });
  return new MongoDocSnapshot(res.id || docRef.id, res.data, docRef, res.exists);
}

export async function getDocFromServer(docRef) {
  return getDoc(docRef);
}

export async function getDocs(colOrQueryRef) {
  if (!colOrQueryRef?.path) {
    throw new Error("Invalid collection or query reference passed to getDocs.");
  }
  const res = await apiDbRequest("/api/db/query", {
    path: colOrQueryRef.path,
    filters: colOrQueryRef.filters || [],
    orderBys: colOrQueryRef.orderBys || [],
    limitCount: colOrQueryRef.limitCount || 0
  });
  const list = Array.isArray(res.docs) ? res.docs : [];
  const docs = list.map((item) => {
    const itemRef = doc(mongoDb, `${colOrQueryRef.path}/${item.id}`);
    return new MongoDocSnapshot(item.id, item.data, itemRef, true);
  });
  return new MongoQuerySnapshot(docs);
}

export async function setDoc(docRef, data, options = {}) {
  if (!docRef?.path) {
    throw new Error("Invalid document reference passed to setDoc.");
  }
  const res = await apiDbRequest("/api/db/doc/set", {
    path: docRef.path,
    data: serializeValue(data || {}),
    merge: Boolean(options?.merge)
  });
  notifyLocalChanges([docRef.collectionKey || getCollectionKeyFromPath(docRef.path)], [docRef.path]);
  return res;
}

export async function updateDoc(docRef, data) {
  if (!docRef?.path) {
    throw new Error("Invalid document reference passed to updateDoc.");
  }
  const res = await apiDbRequest("/api/db/doc/update", {
    path: docRef.path,
    data: serializeValue(data || {})
  });
  notifyLocalChanges([docRef.collectionKey || getCollectionKeyFromPath(docRef.path)], [docRef.path]);
  return res;
}

export async function deleteDoc(docRef) {
  if (!docRef?.path) {
    throw new Error("Invalid document reference passed to deleteDoc.");
  }
  const res = await apiDbRequest("/api/db/doc/delete", {
    path: docRef.path
  });
  notifyLocalChanges([docRef.collectionKey || getCollectionKeyFromPath(docRef.path)], [docRef.path]);
  return res;
}

export function writeBatch() {
  const operations = [];
  const collectionKeys = [];
  const paths = [];

  return {
    set(docRef, data, options = {}) {
      if (!docRef?.path) throw new Error("Invalid document reference in batch.set.");
      operations.push({
        op: "set",
        path: docRef.path,
        data: serializeValue(data || {}),
        merge: Boolean(options?.merge)
      });
      collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
      paths.push(docRef.path);
      return this;
    },
    update(docRef, data) {
      if (!docRef?.path) throw new Error("Invalid document reference in batch.update.");
      operations.push({
        op: "update",
        path: docRef.path,
        data: serializeValue(data || {})
      });
      collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
      paths.push(docRef.path);
      return this;
    },
    delete(docRef) {
      if (!docRef?.path) throw new Error("Invalid document reference in batch.delete.");
      operations.push({
        op: "delete",
        path: docRef.path
      });
      collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
      paths.push(docRef.path);
      return this;
    },
    async commit() {
      if (operations.length === 0) return { ok: true, count: 0 };
      const res = await apiDbRequest("/api/db/batch", { operations });
      notifyLocalChanges(collectionKeys, paths);
      return res;
    }
  };
}

function buildPreconditionFromSnap(docRef, snap) {
  const exists = snap.exists();
  const data = exists ? snap.data() || {} : {};
  const colKey = docRef.collectionKey || getCollectionKeyFromPath(docRef.path);
  const pre = {
    path: docRef.path,
    exists
  };
  if (exists) {
    if (colKey === "orders") {
      pre.expectedFields = {
        status: data.status || "",
        riderUid: data.riderUid || "",
        pendingOfferRiderUid: data.pendingOfferRiderUid || ""
      };
    } else if (colKey === "deliveryPartners") {
      pre.expectedFields = {
        activeOrderId: data.activeOrderId || "",
        isOnline: data.isOnline,
        isAvailable: data.isAvailable
      };
    }
  }
  return pre;
}

export async function runTransaction(_db, updateFn) {
  const maxAttempts = 3;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const operations = [];
    const preconditionsByPath = new Map();
    const collectionKeys = [];
    const paths = [];

    const tx = {
      async get(docRef) {
        const snap = await getDoc(docRef);
        if (!preconditionsByPath.has(docRef.path)) {
          preconditionsByPath.set(docRef.path, buildPreconditionFromSnap(docRef, snap));
        }
        return snap;
      },
      set(docRef, data, options = {}) {
        operations.push({
          op: "set",
          path: docRef.path,
          data: serializeValue(data || {}),
          merge: Boolean(options?.merge)
        });
        collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
        paths.push(docRef.path);
        return tx;
      },
      update(docRef, data) {
        operations.push({
          op: "update",
          path: docRef.path,
          data: serializeValue(data || {})
        });
        collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
        paths.push(docRef.path);
        return tx;
      },
      delete(docRef) {
        operations.push({
          op: "delete",
          path: docRef.path
        });
        collectionKeys.push(docRef.collectionKey || getCollectionKeyFromPath(docRef.path));
        paths.push(docRef.path);
        return tx;
      }
    };

    try {
      const result = await updateFn(tx);
      if (operations.length > 0) {
        await apiDbRequest("/api/db/batch", {
          operations,
          preconditions: Array.from(preconditionsByPath.values())
        });
        notifyLocalChanges(collectionKeys, paths);
      }
      return result;
    } catch (err) {
      lastError = err;
      if (err?.statusCode === 409 && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 80 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError || new Error("Transaction failed.");
}

export function onSnapshot(refOrQuery, onNext, onError) {
  if (!refOrQuery?.path) {
    const err = new Error("Invalid target passed to onSnapshot.");
    if (onError) onError(err);
    return () => {};
  }

  const isDoc = refOrQuery.__type === "docRef";
  const sub = {
    path: refOrQuery.path,
    collectionKey: refOrQuery.collectionKey || getCollectionKeyFromPath(refOrQuery.path),
    closed: false,
    pendingTimer: null,
    inFlight: false,
    queued: false,
    async refresh() {
      if (sub.closed) return;
      if (sub.inFlight) {
        sub.queued = true;
        return;
      }
      sub.inFlight = true;
      try {
        const snap = isDoc ? await getDoc(refOrQuery) : await getDocs(refOrQuery);
        if (!sub.closed && onNext) {
          onNext(snap);
        }
      } catch (err) {
        if (!sub.closed && onError) {
          onError(err);
        }
      } finally {
        sub.inFlight = false;
        if (sub.queued && !sub.closed) {
          sub.queued = false;
          void sub.refresh();
        }
      }
    }
  };

  subscriptions.add(sub);
  void sub.refresh();
  void ensureSseConnected(false);

  return () => {
    sub.closed = true;
    if (sub.pendingTimer) {
      clearTimeout(sub.pendingTimer);
      sub.pendingTimer = null;
    }
    subscriptions.delete(sub);
    if (subscriptions.size === 0) {
      disconnectSseStream();
    }
  };
}

export async function testMongoDbHealth() {
  try {
    const res = await fetch("/api/db/health");
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn("MongoDB health check status:", res.status, data?.error || "");
      return false;
    }
    return Boolean(data?.ok);
  } catch (err) {
    console.warn("MongoDB health check failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function syncEntityViaServer() {
  return null;
}
