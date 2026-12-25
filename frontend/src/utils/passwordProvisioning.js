import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  updateProfile
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from "./mongoDbClient";
import { buildDefaultRestaurantEmail } from "../data/seedCatalog";
import { getRestaurantCoords } from "./coordinates";
import { auth, db, getProvisionerAuth, sendPasswordResetEmail } from "../firebase";
import { syncEntityViaServer } from "./mongoDbClient";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export { buildDefaultRestaurantEmail };

export function isValidEmailAddress(email) {
  return EMAIL_REGEX.test(String(email || "").trim());
}

function clampSafeDistanceKm(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0.1) return 1.8;
  return Math.min(50, Number(num.toFixed(1)));
}

function hasInvalidDistanceKm(val) {
  return typeof val !== "number" || !Number.isFinite(val) || val < 0.1 || val > 50;
}

const VALID_RESTAURANT_KEYS = new Set([
  "ownerId", "name", "city", "locality", "cuisines", "rating", "ratingCount",
  "deliveryTimeMins", "costForTwo", "distanceKm", "offerText",
  "imageUrl", "featuredDish", "isPureVeg", "isOpen", "lat", "lng",
  "email", "phone", "address", "logoUrl", "coverImageUrl", "description",
  "openingHours", "prepTimeMins", "commissionPct", "isPaused", "holidayNotice",
  "accountUid", "accountEmail", "accountProvisionedStatus", "approvalStatus", "accountStatus",
  "id", "createdAt", "updatedAt"
]);

export function isFirestoreTimestampLike(val) {
  return Boolean(
    val &&
      typeof val === "object" &&
      (typeof val.toDate === "function" || typeof val.seconds === "number")
  );
}

function isValidFirestoreIdValue(val) {
  return typeof val === "string" && val.length >= 1 && val.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(val);
}

export function isExistingRestaurantSchemaValid(docData) {
  if (!docData || typeof docData !== "object") return false;
  for (const k of Object.keys(docData)) {
    if (!VALID_RESTAURANT_KEYS.has(k)) return false;
  }
  const req = [
    "name", "city", "locality", "cuisines", "rating", "ratingCount",
    "deliveryTimeMins", "costForTwo", "distanceKm", "offerText",
    "imageUrl", "featuredDish", "isPureVeg", "isOpen", "createdAt", "updatedAt"
  ];
  for (const k of req) {
    if (!(k in docData)) return false;
  }
  if (!isFirestoreTimestampLike(docData.createdAt) || !isFirestoreTimestampLike(docData.updatedAt)) return false;
  if ("ownerId" in docData && !isValidFirestoreIdValue(docData.ownerId)) return false;
  if (typeof docData.name !== "string" || docData.name.length < 1 || docData.name.length > 100) return false;
  if (typeof docData.city !== "string" || docData.city.length < 1 || docData.city.length > 60) return false;
  if (typeof docData.locality !== "string" || docData.locality.length < 1 || docData.locality.length > 80) return false;
  if (typeof docData.cuisines !== "string" || docData.cuisines.length < 1 || docData.cuisines.length > 140) return false;
  if (typeof docData.rating !== "number" || !Number.isFinite(docData.rating) || docData.rating < 0 || docData.rating > 5) return false;
  if (typeof docData.ratingCount !== "number" || !Number.isFinite(docData.ratingCount) || docData.ratingCount < 0 || docData.ratingCount > 1000000) return false;
  if (typeof docData.deliveryTimeMins !== "number" || !Number.isFinite(docData.deliveryTimeMins) || docData.deliveryTimeMins < 5 || docData.deliveryTimeMins > 120) return false;
  if (typeof docData.costForTwo !== "number" || !Number.isFinite(docData.costForTwo) || docData.costForTwo < 50 || docData.costForTwo > 20000) return false;
  if (hasInvalidDistanceKm(docData.distanceKm)) return false;
  if (typeof docData.offerText !== "string" || docData.offerText.length > 80) return false;
  if (typeof docData.imageUrl !== "string" || docData.imageUrl.length < 1 || docData.imageUrl.length > 500) return false;
  if (typeof docData.featuredDish !== "string" || docData.featuredDish.length < 1 || docData.featuredDish.length > 100) return false;
  if (typeof docData.isPureVeg !== "boolean" || typeof docData.isOpen !== "boolean") return false;
  if ("lat" in docData && (typeof docData.lat !== "number" || !Number.isFinite(docData.lat) || docData.lat < -90 || docData.lat > 90)) return false;
  if ("lng" in docData && (typeof docData.lng !== "number" || !Number.isFinite(docData.lng) || docData.lng < -180 || docData.lng > 180)) return false;
  if ("email" in docData && (typeof docData.email !== "string" || docData.email.length > 150)) return false;
  if ("phone" in docData && (typeof docData.phone !== "string" || docData.phone.length > 24)) return false;
  if ("address" in docData && (typeof docData.address !== "string" || docData.address.length > 240)) return false;
  if ("logoUrl" in docData && (typeof docData.logoUrl !== "string" || docData.logoUrl.length > 500)) return false;
  if ("coverImageUrl" in docData && (typeof docData.coverImageUrl !== "string" || docData.coverImageUrl.length > 500)) return false;
  if ("description" in docData && (typeof docData.description !== "string" || docData.description.length > 400)) return false;
  if ("openingHours" in docData && (typeof docData.openingHours !== "string" || docData.openingHours.length > 120)) return false;
  if ("prepTimeMins" in docData && (typeof docData.prepTimeMins !== "number" || !Number.isFinite(docData.prepTimeMins) || docData.prepTimeMins < 5 || docData.prepTimeMins > 120)) return false;
  if ("commissionPct" in docData && (typeof docData.commissionPct !== "number" || !Number.isFinite(docData.commissionPct) || docData.commissionPct < 0 || docData.commissionPct > 50)) return false;
  if ("isPaused" in docData && typeof docData.isPaused !== "boolean") return false;
  if ("holidayNotice" in docData && (typeof docData.holidayNotice !== "string" || docData.holidayNotice.length > 200)) return false;
  if ("accountUid" in docData && (typeof docData.accountUid !== "string" || docData.accountUid.length > 128)) return false;
  if ("accountEmail" in docData && (typeof docData.accountEmail !== "string" || docData.accountEmail.length > 150)) return false;
  if ("accountProvisionedStatus" in docData && !["unprovisioned", "provisioned", "pending_email"].includes(docData.accountProvisionedStatus)) return false;
  if ("approvalStatus" in docData && !["approved", "pending", "rejected"].includes(docData.approvalStatus)) return false;
  if ("accountStatus" in docData && !["active", "suspended"].includes(docData.accountStatus)) return false;
  return true;
}

export function buildSanitizedRestaurantPayload(rest, overrides = {}) {
  const coords =
    typeof rest.lat === "number" && Number.isFinite(rest.lat) && typeof rest.lng === "number" && Number.isFinite(rest.lng)
      ? { lat: Math.max(-90, Math.min(90, rest.lat)), lng: Math.max(-180, Math.min(180, rest.lng)) }
      : getRestaurantCoords(rest);
  const rawCost = Number(rest.costForTwo);
  const safeCost = Number.isFinite(rawCost) ? Math.max(50, Math.min(20000, rawCost)) : 450;
  const rawEta = Number(rest.deliveryTimeMins);
  const safeEta = Number.isFinite(rawEta) ? Math.max(5, Math.min(120, rawEta)) : 30;
  const rawRating = Number(rest.rating);
  const safeRating = Number.isFinite(rawRating) ? Math.max(0, Math.min(5, rawRating)) : 4.5;
  const rawRatingCount = Number(rest.ratingCount);
  const safeRatingCount = Number.isFinite(rawRatingCount) ? Math.max(0, Math.min(1000000, rawRatingCount)) : 120;
  const rawOwnerId = String(rest.ownerId || "").trim();
  const safeOwnerId = isValidFirestoreIdValue(rawOwnerId) ? rawOwnerId : "platform_catalog";

  return {
    ownerId: safeOwnerId,
    name: String(rest.name || "Cravix Partner").trim().slice(0, 100) || "Cravix Partner",
    city: String(rest.city || "Bengaluru").trim().slice(0, 60) || "Bengaluru",
    locality: String(rest.locality || "Indiranagar").trim().slice(0, 80) || "Indiranagar",
    cuisines: String(rest.cuisines || "Indian").trim().slice(0, 140) || "Indian",
    rating: safeRating,
    ratingCount: safeRatingCount,
    deliveryTimeMins: safeEta,
    costForTwo: safeCost,
    distanceKm: clampSafeDistanceKm(rest.distanceKm),
    offerText: String(rest.offerText || "").slice(0, 80),
    imageUrl:
      String(
        rest.imageUrl ||
          "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&q=80"
      ).slice(0, 500) || "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&q=80",
    featuredDish: String(rest.featuredDish || "Signature Special").trim().slice(0, 100) || "Signature Special",
    isPureVeg: Boolean(rest.isPureVeg),
    isOpen: rest.isOpen !== false,
    lat: coords.lat,
    lng: coords.lng,
    ...(typeof rest.email === "string" && rest.email.trim() ? { email: rest.email.trim().slice(0, 150) } : {}),
    ...(typeof rest.phone === "string" && rest.phone.trim() ? { phone: rest.phone.trim().slice(0, 24) } : {}),
    ...(typeof rest.address === "string" && rest.address.trim() ? { address: rest.address.trim().slice(0, 240) } : {}),
    ...(typeof rest.logoUrl === "string" && rest.logoUrl.trim() ? { logoUrl: rest.logoUrl.trim().slice(0, 500) } : {}),
    ...(typeof rest.coverImageUrl === "string" && rest.coverImageUrl.trim() ? { coverImageUrl: rest.coverImageUrl.trim().slice(0, 500) } : {}),
    ...(typeof rest.description === "string" && rest.description.trim() ? { description: rest.description.trim().slice(0, 400) } : {}),
    ...(typeof rest.openingHours === "string" && rest.openingHours.trim() ? { openingHours: rest.openingHours.trim().slice(0, 120) } : {}),
    ...(typeof rest.prepTimeMins === "number" && Number.isFinite(rest.prepTimeMins) && rest.prepTimeMins >= 5 && rest.prepTimeMins <= 120 ? { prepTimeMins: rest.prepTimeMins } : {}),
    ...(typeof rest.commissionPct === "number" && Number.isFinite(rest.commissionPct) && rest.commissionPct >= 0 && rest.commissionPct <= 50 ? { commissionPct: rest.commissionPct } : {}),
    ...(typeof rest.isPaused === "boolean" ? { isPaused: rest.isPaused } : {}),
    ...(typeof rest.holidayNotice === "string" && rest.holidayNotice.trim() ? { holidayNotice: rest.holidayNotice.trim().slice(0, 200) } : {}),
    ...(typeof rest.accountUid === "string" && rest.accountUid.trim() ? { accountUid: rest.accountUid.trim().slice(0, 128) } : {}),
    ...(typeof rest.accountEmail === "string" && rest.accountEmail.trim() ? { accountEmail: rest.accountEmail.trim().slice(0, 150) } : {}),
    ...(["unprovisioned", "provisioned", "pending_email"].includes(rest.accountProvisionedStatus)
      ? { accountProvisionedStatus: rest.accountProvisionedStatus }
      : {}),
    ...(["approved", "pending", "rejected"].includes(rest.approvalStatus)
      ? { approvalStatus: rest.approvalStatus }
      : {}),
    ...(["active", "suspended"].includes(rest.accountStatus)
      ? { accountStatus: rest.accountStatus }
      : {}),
    ...overrides
  };
}

function buildNextAliasEmail(email, attempt) {
  const clean = String(email || "").trim().toLowerCase();
  const at = clean.indexOf("@");
  if (at <= 0) return clean;
  const local = clean.slice(0, at).replace(/\.p\d+$/, "").slice(0, 44);
  const domain = clean.slice(at + 1);
  if (attempt >= 5) {
    const suffix = Math.random().toString(36).slice(2, 6);
    return `${local}.p${attempt}${suffix}@${domain}`;
  }
  return `${local}.p${attempt}@${domain}`;
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateTempPasswordsFromServer({ idToken, adminUser = null, count = 1 }) {
  const sendReq = async (token) => {
    const res = await fetch("/api/admin/generate-temp-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ count })
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  let { res, data } = await sendReq(idToken);
  if ((res.status === 401 || res.status === 403) && adminUser && typeof adminUser.getIdToken === "function") {
    const freshToken = await adminUser.getIdToken(true);
    ({ res, data } = await sendReq(freshToken));
  }
  if (!res.ok) {
    throw new Error(data.error || `Unable to generate temporary password on server (${res.status}).`);
  }
  return data;
}

export async function logAccountActivity({
  actionType,
  restaurantId = "",
  restaurantName = "",
  targetUid = "",
  targetEmail = "",
  actorUid,
  note = ""
}) {
  if (!actorUid || !actionType) return null;
  const logId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    actionType: String(actionType).slice(0, 60),
    ...(restaurantId ? { restaurantId: String(restaurantId).slice(0, 128) } : {}),
    ...(restaurantName ? { restaurantName: String(restaurantName).slice(0, 100) } : {}),
    ...(targetUid ? { targetUid: String(targetUid).slice(0, 128) } : {}),
    ...(targetEmail ? { targetEmail: String(targetEmail).slice(0, 150) } : {}),
    actorUid: String(actorUid).slice(0, 128),
    ...(note ? { note: String(note).slice(0, 240) } : {}),
    createdAt: serverTimestamp()
  };
  await setDoc(doc(db, "accountActivityLogs", logId), payload);
  void syncEntityViaServer("accountActivityLog", {
    id: logId,
    ...payload,
    createdAtIso: new Date().toISOString()
  });
  return logId;
}

export async function assignRestaurantEmail({ adminUser, restaurant, email }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!isValidEmailAddress(normalizedEmail)) {
    throw new Error("Enter a valid business email address.");
  }
  if (!restaurant?.id) {
    throw new Error("Restaurant record is required.");
  }
  const restRef = doc(db, "restaurants", restaurant.id);
  const hasUid = Boolean(restaurant.ownerId && restaurant.ownerId !== "platform_catalog") || Boolean(restaurant.accountUid);
  const existingSnap = await getDoc(restRef);
  const existingData = existingSnap.exists() ? existingSnap.data() : null;
  if (existingData && isExistingRestaurantSchemaValid(existingData)) {
    await updateDoc(restRef, {
      email: normalizedEmail.slice(0, 150),
      accountEmail: normalizedEmail.slice(0, 150),
      accountProvisionedStatus: hasUid ? "provisioned" : "unprovisioned",
      updatedAt: serverTimestamp()
    });
  } else {
    await setDoc(
      restRef,
      buildSanitizedRestaurantPayload(
        { ...(existingData || {}), ...restaurant },
        {
          email: normalizedEmail.slice(0, 150),
          accountEmail: normalizedEmail.slice(0, 150),
          accountProvisionedStatus: hasUid ? "provisioned" : "unprovisioned",
          createdAt: existingData?.createdAt && isFirestoreTimestampLike(existingData.createdAt)
            ? existingData.createdAt
            : serverTimestamp(),
          updatedAt: serverTimestamp()
        }
      )
    );
  }
  await logAccountActivity({
    actionType: "restaurant_email_assigned",
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    targetUid: restaurant.accountUid || restaurant.ownerId || "",
    targetEmail: normalizedEmail,
    actorUid: adminUser.uid,
    note: `Verified business email set to ${normalizedEmail}`
  });
  return normalizedEmail;
}

export async function provisionRestaurantAccount({
  adminUser,
  restaurant,
  emailOverride = "",
  tempPasswordOverride = "",
  requirePasswordChange = true,
  skipVerificationEmail = false,
  knownRestExists = null,
  existingRestData = null,
  skipAuditLog = false
}) {
  if (!adminUser?.uid) throw new Error("Admin authentication required.");
  if (!restaurant?.id) throw new Error("Missing restaurant record.");

  const existingOwner =
    restaurant.accountUid ||
    (restaurant.ownerId && restaurant.ownerId !== "platform_catalog" ? restaurant.ownerId : "");
  if (existingOwner) {
    throw new Error(`${restaurant.name} already has a linked login account.`);
  }

  let targetEmail = String(emailOverride || restaurant.accountEmail || restaurant.email || "")
    .trim()
    .toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    throw new Error(`Missing or invalid email for ${restaurant.name}. Assign a valid email first.`);
  }

  let tempPassword = String(tempPasswordOverride || "").trim();
  if (tempPassword && tempPassword.length < 6) {
    throw new Error("Initial password must be at least 6 characters long.");
  }
  if (!tempPassword) {
    const idToken = await adminUser.getIdToken();
    tempPassword = (await generateTempPasswordsFromServer({ idToken, adminUser, count: 1 })).tempPassword;
  }

  const provAuth = await getProvisionerAuth();
  let credUser = null;
  let createdUid = "";
  const isAutoCravixEmail = targetEmail.endsWith("@cravix.in");
  const maxAttempts = isAutoCravixEmail ? 7 : 2;
  let rateLimitRetries = 0;

  try {
    let lastAuthErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const candidateEmail =
        attempt === 1 ? targetEmail : buildNextAliasEmail(targetEmail, attempt);
      try {
        const cred = await createUserWithEmailAndPassword(provAuth, candidateEmail, tempPassword);
        credUser = cred.user;
        createdUid = cred.user.uid;
        targetEmail = candidateEmail;
        try {
          await updateProfile(cred.user, {
            displayName: String(restaurant.name || "Cravix Restaurant Partner").slice(0, 100)
          });
        } catch {
        }
        if (!skipVerificationEmail && !candidateEmail.endsWith("@cravix.in")) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
          }
        }
        lastAuthErr = null;
        break;
      } catch (err) {
        lastAuthErr = err;
        const code = err && typeof err === "object" ? String(err.code || "") : "";
        if (code === "auth/email-already-in-use" && isAutoCravixEmail && attempt < maxAttempts) {
          continue;
        }
        if (code === "auth/too-many-requests" && rateLimitRetries < 2) {
          rateLimitRetries += 1;
          await sleepMs(rateLimitRetries * 3000);
          attempt -= 1;
          continue;
        }
        break;
      }
    }

    if (lastAuthErr) {
      const code = lastAuthErr && typeof lastAuthErr === "object" ? String(lastAuthErr.code || "") : "";
      if (code === "auth/email-already-in-use") {
        throw new Error(
          `Login email ${targetEmail} is already registered in Firebase Auth. Assign a unique email or use Password Reset.`
        );
      }
      if (code === "auth/operation-not-allowed") {
        const fatal = new Error(
          "Email/Password sign-in is disabled in Firebase Authentication. Enable Email/Password in Firebase Console → Authentication → Sign-in method."
        );
        fatal.isFatalAuthConfig = true;
        throw fatal;
      }
      if (code === "auth/too-many-requests") {
        const rateErr = new Error(
          "Firebase Auth rate limit reached temporarily. Wait a few seconds and click Create All again to resume remaining restaurants."
        );
        rateErr.isRateLimit = true;
        throw rateErr;
      }
      throw lastAuthErr;
    }

    const restRef = doc(db, "restaurants", restaurant.id);
    let resolvedRestExists = false;
    let resolvedExistingData = null;

    if (knownRestExists === false) {
      resolvedRestExists = false;
      resolvedExistingData = null;
    } else if (knownRestExists === true && existingRestData) {
      resolvedRestExists = true;
      resolvedExistingData = existingRestData;
    } else {
      const existingSnap = await getDoc(restRef);
      resolvedRestExists = existingSnap.exists();
      resolvedExistingData = resolvedRestExists ? existingSnap.data() : null;
    }

    const safeEmail = targetEmail.slice(0, 150);
    const safeName = String(restaurant.name || "Cravix Partner").trim().slice(0, 100) || "Cravix Partner";
    const safeCity = String(restaurant.city || "Bengaluru").trim().slice(0, 60) || "Bengaluru";
    const safeLocality = String(restaurant.locality || "Indiranagar").trim().slice(0, 80) || "Indiranagar";
    const safeCuisines = String(restaurant.cuisines || "Indian").trim().slice(0, 140) || "Indian";
    const safePhone = String(restaurant.phone || "").trim().slice(0, 20);
    const safeRestIdForProfile = isValidFirestoreIdValue(restaurant.id) ? restaurant.id : "";

    const userWriteFn = async () => {
      try {
        await setDoc(doc(db, "users", createdUid), {
          uid: createdUid,
          displayName: safeName,
          email: safeEmail,
          savedCity: safeCity,
          savedLocality: safeLocality,
          accountRole: "restaurant",
          partnerBusinessName: safeName,
          partnerCuisines: safeCuisines,
          phone: safePhone,
          partnerApprovalStatus: "approved",
          partnerApprovalNote: "Auto-provisioned by Cravix Super Admin",
          partnerReviewedByUid: adminUser.uid,
          partnerReviewedAt: serverTimestamp(),
          ...(safeRestIdForProfile ? { claimedRestaurantId: safeRestIdForProfile, linkedRestaurantId: safeRestIdForProfile } : {}),
          accountStatus: "active",
          mustChangePassword: Boolean(requirePasswordChange),
          provisionedByUid: adminUser.uid,
          provisionedAt: serverTimestamp(),
          emailVerifiedFlag: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`[users/${createdUid} write failed]: ${msg}`);
      }
    };

    const restWriteFn = async () => {
      try {
        if (resolvedRestExists && isExistingRestaurantSchemaValid(resolvedExistingData)) {
          await updateDoc(restRef, {
            ownerId: createdUid,
            email: safeEmail,
            accountUid: createdUid,
            accountEmail: safeEmail,
            accountProvisionedStatus: "provisioned",
            approvalStatus: "approved",
            accountStatus: "active",
            updatedAt: serverTimestamp()
          });
          return;
        }
        const sanitized = buildSanitizedRestaurantPayload(
          { ...(resolvedExistingData || {}), ...restaurant },
          {
            ownerId: createdUid,
            email: safeEmail,
            accountUid: createdUid,
            accountEmail: safeEmail,
            accountProvisionedStatus: "provisioned",
            approvalStatus: "approved",
            accountStatus: "active",
            createdAt:
              resolvedExistingData?.createdAt && isFirestoreTimestampLike(resolvedExistingData.createdAt)
                ? resolvedExistingData.createdAt
                : serverTimestamp(),
            updatedAt: serverTimestamp()
          }
        );
        await setDoc(restRef, sanitized);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`[restaurants/${restaurant.id} write failed]: ${msg}`);
      }
    };

    try {
      await Promise.all([userWriteFn(), restWriteFn()]);
    } catch (writeErr) {
      if (credUser) {
        try {
          await credUser.delete();
        } catch {
        }
      }
      throw writeErr;
    }
  } finally {
    try {
      await signOut(provAuth);
    } catch {
    }
  }

  if (!skipAuditLog) {
    try {
      await logAccountActivity({
        actionType: "restaurant_account_created",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        targetUid: createdUid,
        targetEmail,
        actorUid: adminUser.uid,
        note: "Individual restaurant login provisioned"
      });
    } catch {
    }
  }

  return {
    uid: createdUid,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    email: targetEmail,
    tempPassword
  };
}

export async function provisionDeliveryPartnerAccount({
  adminUser,
  displayName,
  email,
  phone,
  vehicleType,
  city,
  locality,
  licenseNumber = "",
  tempPasswordOverride = "",
  requirePasswordChange = true,
  startOnline = true
}) {
  if (!adminUser?.uid) throw new Error("Admin authentication required.");
  const targetEmail = String(email || "").trim().toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    throw new Error("Enter a valid email address for the delivery partner.");
  }
  const cleanName = String(displayName || "").trim();
  if (cleanName.length < 2) {
    throw new Error("Enter the delivery partner's full name.");
  }
  let tempPassword = String(tempPasswordOverride || "").trim();
  if (tempPassword && tempPassword.length < 6) {
    throw new Error("Initial password must be at least 6 characters long.");
  }
  if (!tempPassword) {
    const idToken = await adminUser.getIdToken();
    tempPassword = (await generateTempPasswordsFromServer({ idToken, adminUser, count: 1 })).tempPassword;
  }

  const provAuth = await getProvisionerAuth();
  let credUser = null;
  let createdUid = "";
  try {
    const cred = await createUserWithEmailAndPassword(provAuth, targetEmail, tempPassword);
    credUser = cred.user;
    createdUid = cred.user.uid;
    await updateProfile(cred.user, { displayName: cleanName });
    if (!targetEmail.endsWith("@cravix.in")) {
      try {
        await sendEmailVerification(cred.user);
      } catch {
      }
    }

    const coords = getRestaurantCoords({ city: city || "Bengaluru", locality: locality || "Indiranagar" });

    try {
      await setDoc(doc(db, "users", createdUid), {
        uid: createdUid,
        displayName: cleanName,
        email: targetEmail,
        savedCity: city || "Bengaluru",
        savedLocality: locality || "Indiranagar",
        accountRole: "delivery_partner",
        vehicleType: vehicleType || "Motorcycle / Scooter",
        phone: String(phone || "").trim(),
        licenseNumber: String(licenseNumber || "").trim(),
        verificationDocStatus: licenseNumber ? "pending" : "unverified",
        partnerApprovalStatus: "approved",
        partnerApprovalNote: "Created and approved by Cravix Super Admin",
        partnerReviewedByUid: adminUser.uid,
        partnerReviewedAt: serverTimestamp(),
        accountStatus: "active",
        mustChangePassword: Boolean(requirePasswordChange),
        provisionedByUid: adminUser.uid,
        provisionedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      await setDoc(doc(db, "deliveryPartners", createdUid), {
        uid: createdUid,
        displayName: cleanName,
        phone: String(phone || "").trim(),
        vehicleType: vehicleType || "Motorcycle / Scooter",
        city: city || "Bengaluru",
        locality: locality || "Indiranagar",
        lat: coords.lat,
        lng: coords.lng,
        isOnline: Boolean(startOnline),
        isAvailable: true,
        activeOrderId: "",
        locationUpdatedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (writeErr) {
      if (credUser) {
        try {
          await credUser.delete();
        } catch {
        }
      }
      throw writeErr;
    }
  } finally {
    try {
      await signOut(provAuth);
    } catch {
    }
  }

  await logAccountActivity({
    actionType: "delivery_account_created",
    targetUid: createdUid,
    targetEmail,
    actorUid: adminUser.uid,
    note: `Created delivery partner ${cleanName} (${city || "Bengaluru"})`
  });

  return {
    uid: createdUid,
    displayName: cleanName,
    email: targetEmail,
    tempPassword
  };
}

export async function bulkAssignMissingRestaurantEmails({
  adminUser,
  restaurants,
  onProgress
}) {
  if (!adminUser?.uid) throw new Error("Admin authentication required.");
  const missing = restaurants.filter((r) => {
    const email = String(r.accountEmail || r.email || r.resolvedEmail || "").trim().toLowerCase();
    return Boolean(r?.id) && !isValidEmailAddress(email);
  });

  if (missing.length === 0) {
    return { assigned: [], totalMissing: 0 };
  }

  const usedEmails = new Set();
  for (const r of restaurants) {
    const existing = String(r.accountEmail || r.email || r.resolvedEmail || "").trim().toLowerCase();
    if (isValidEmailAddress(existing)) {
      usedEmails.add(existing);
    }
  }

  const existingSnap = await getDocs(collection(db, "restaurants"));
  const existingDocById = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));

  const assigned = [];
  let batch = writeBatch(db);
  let batchOps = 0;

  const commitIfNeeded = async (force = false) => {
    if (batchOps >= 250 || (force && batchOps > 0)) {
      await batch.commit();
      batch = writeBatch(db);
      batchOps = 0;
    }
  };

  for (let i = 0; i < missing.length; i++) {
    const rest = missing[i];
    if (onProgress) {
      onProgress({ current: i + 1, total: missing.length, name: rest.name });
    }
    let candidate = buildDefaultRestaurantEmail(rest);
    if (usedEmails.has(candidate)) {
      const [local, domain] = candidate.split("@");
      let suffix = 2;
      while (usedEmails.has(`${local}.${suffix}@${domain}`)) {
        suffix += 1;
      }
      candidate = `${local}.${suffix}@${domain}`;
    }
    usedEmails.add(candidate);

    const restRef = doc(db, "restaurants", rest.id);
    const hasUid =
      Boolean(rest.accountUid) ||
      Boolean(rest.ownerId && rest.ownerId !== "platform_catalog");

    const existingDoc = existingDocById.get(rest.id);
    if (existingDoc && isExistingRestaurantSchemaValid(existingDoc)) {
      batch.update(restRef, {
        email: candidate,
        accountEmail: candidate,
        accountProvisionedStatus: hasUid ? "provisioned" : "unprovisioned",
        updatedAt: serverTimestamp()
      });
    } else {
      batch.set(
        restRef,
        buildSanitizedRestaurantPayload(
          { ...(existingDoc || {}), ...rest },
          {
            email: candidate,
            accountEmail: candidate,
            accountProvisionedStatus: hasUid ? "provisioned" : "unprovisioned",
            createdAt:
              existingDoc?.createdAt && isFirestoreTimestampLike(existingDoc.createdAt)
                ? existingDoc.createdAt
                : serverTimestamp(),
            updatedAt: serverTimestamp()
          }
        )
      );
    }

    batchOps += 1;
    assigned.push({
      restaurantId: rest.id,
      restaurantName: rest.name,
      email: candidate
    });
    await commitIfNeeded();
  }

  await commitIfNeeded(true);

  await logAccountActivity({
    actionType: "restaurant_emails_auto_assigned",
    actorUid: adminUser.uid,
    note: `Auto-assigned unique business emails for ${assigned.length} existing restaurants`
  });

  return { assigned, totalMissing: missing.length };
}

export async function bulkProvisionExistingRestaurants({
  adminUser,
  restaurants,
  processAll = true,
  maxCount = 0,
  customInitialPassword = "",
  requirePasswordChange = true,
  onProgress,
  onItemCreated,
  shouldStop
}) {
  const cleanCustomPwd = String(customInitialPassword || "").trim();
  if (cleanCustomPwd && cleanCustomPwd.length < 6) {
    throw new Error("Custom initial password must be at least 6 characters long.");
  }

  const eligible = restaurants.filter((r) => {
    const hasAccount = Boolean(r.accountUid) || Boolean(r.ownerId && r.ownerId !== "platform_catalog");
    const email = r.accountEmail || r.email || r.resolvedEmail || "";
    return !hasAccount && isValidEmailAddress(email);
  });

  const created = [];
  const failed = [];
  if (eligible.length === 0) {
    return { created, failed, remaining: 0, haltedReason: "" };
  }

  const targetList =
    maxCount > 0
      ? eligible.slice(0, maxCount)
      : processAll
        ? eligible
        : eligible.slice(0, 50);

  const existingSnap = await getDocs(collection(db, "restaurants"));
  const existingDocById = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));

  let haltedReason = "";
  let processedCount = 0;

  for (let start = 0; start < targetList.length; start += 50) {
    if (shouldStop?.()) {
      haltedReason = "Paused by admin";
      break;
    }
    const chunk = targetList.slice(start, start + 50);
    let passwords = [];
    if (!cleanCustomPwd) {
      const idToken = await adminUser.getIdToken();
      const resp = await generateTempPasswordsFromServer({
        idToken,
        adminUser,
        count: chunk.length
      });
      passwords = resp.passwords || [];
    }

    for (let i = 0; i < chunk.length; i++) {
      if (shouldStop?.()) {
        haltedReason = "Paused by admin";
        break;
      }
      const rest = chunk[i];
      processedCount += 1;
      if (onProgress) {
        onProgress({
          current: processedCount,
          total: targetList.length,
          name: rest.name,
          createdCount: created.length,
          failedCount: failed.length
        });
      }
      try {
        const existingDoc = existingDocById.get(rest.id) || null;
        const result = await provisionRestaurantAccount({
          adminUser,
          restaurant: rest,
          emailOverride: rest.resolvedEmail || rest.accountEmail || rest.email || "",
          tempPasswordOverride: cleanCustomPwd || passwords[i] || "",
          requirePasswordChange: Boolean(requirePasswordChange),
          skipVerificationEmail: true,
          knownRestExists: Boolean(existingDoc),
          existingRestData: existingDoc,
          skipAuditLog: true
        });
        existingDocById.set(rest.id, { ...(existingDoc || {}), ownerId: result.uid, distanceKm: clampSafeDistanceKm(rest.distanceKm) });
        created.push(result);
        if (onItemCreated) {
          onItemCreated(result);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Provisioning failed.";
        failed.push({
          restaurantId: rest.id,
          restaurantName: rest.name,
          email: rest.resolvedEmail || rest.accountEmail || rest.email || "",
          error: msg
        });
        if (err && typeof err === "object" && (err.isFatalAuthConfig || err.isRateLimit)) {
          haltedReason = msg;
          break;
        }
      }
      if (i + 1 < chunk.length && !shouldStop?.()) {
        await sleepMs(targetList.length > 20 ? 120 : 50);
      }
    }

    if (haltedReason) {
      break;
    }
  }

  if (created.length > 0) {
    try {
      await logAccountActivity({
        actionType: "restaurant_bulk_accounts_created",
        actorUid: adminUser.uid,
        note: `Bulk provisioned ${created.length} restaurant login accounts${failed.length > 0 ? ` (${failed.length} skipped/failed)` : ""}`
      });
    } catch {
    }
  }

  const attemptedIds = new Set([
    ...created.map((c) => c.restaurantId),
    ...failed.map((f) => f.restaurantId)
  ]);
  const remaining = eligible.filter((r) => !attemptedIds.has(r.id)).length;

  return {
    created,
    failed,
    remaining,
    haltedReason
  };
}

export async function triggerPartnerPasswordReset({
  adminUser,
  email,
  targetUid = "",
  restaurantId = "",
  restaurantName = ""
}) {
  const targetEmail = String(email || "").trim().toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    throw new Error("A valid account email is required to send password reset instructions.");
  }
  await sendPasswordResetEmail(auth, targetEmail);
  if (targetUid) {
    try {
      await updateDoc(doc(db, "users", targetUid), {
        mustChangePassword: true,
        updatedAt: serverTimestamp()
      });
    } catch {
    }
  }
  await logAccountActivity({
    actionType: "password_reset_sent",
    restaurantId,
    restaurantName,
    targetUid,
    targetEmail,
    actorUid: adminUser.uid,
    note: `Password reset email dispatched to ${targetEmail}`
  });
  return true;
}

export async function togglePartnerAccountStatus({
  adminUser,
  targetUid,
  targetEmail = "",
  restaurantId = "",
  restaurantName = "",
  suspend
}) {
  const nextStatus = suspend ? "suspended" : "active";
  if (targetUid) {
    await updateDoc(doc(db, "users", targetUid), {
      accountStatus: nextStatus,
      updatedAt: serverTimestamp()
    });
  }
  if (restaurantId) {
    try {
      await updateDoc(doc(db, "restaurants", restaurantId), {
        accountStatus: nextStatus,
        ...(suspend ? { isOpen: false } : {}),
        updatedAt: serverTimestamp()
      });
    } catch {
    }
  }
  await logAccountActivity({
    actionType: suspend ? "account_suspended" : "account_activated",
    restaurantId,
    restaurantName,
    targetUid,
    targetEmail,
    actorUid: adminUser.uid,
    note: `Account status updated to ${nextStatus}`
  });
  return nextStatus;
}

export async function exportAdminDataset({ idToken, dataset, format = "csv", rows = [] }) {
  const res = await fetch("/api/admin/export", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify({ dataset, format, rows })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to export dataset.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cravix_${dataset}_${new Date().toISOString().slice(0, 10)}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
