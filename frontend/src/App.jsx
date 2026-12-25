import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from "./utils/mongoDbClient";
import {
  ChevronDown,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  ShoppingBag,
  SlidersHorizontal
} from "lucide-react";
import { AdminDashboard } from "./components/AdminDashboard";
import { AddressesView } from "./components/AddressesView";
import { CartDrawer } from "./components/CartDrawer";
import { DeliveryPartnerDashboard } from "./components/DeliveryPartnerDashboard";
import { DiningAssistantDrawer } from "./components/DiningAssistantDrawer";
import { DiscoveryMapView } from "./components/DiscoveryMapView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FoodImage } from "./components/FoodImage";
import { GlobalSearchBar } from "./components/GlobalSearchBar";
import { LandingPage } from "./components/LandingPage";
import { Sidebar } from "./components/Sidebar";
import { LiveOrderTracker } from "./components/LiveOrderTracker";
import { LocationModal } from "./components/LocationModal";
import { OrderStatusNotificationBanner } from "./components/OrderStatusNotificationBanner";
import { OrderSuccessModal } from "./components/OrderSuccessModal";
import { RestaurantCard } from "./components/RestaurantCard";
import { RestaurantLoginPage } from "./components/RestaurantLoginPage";
import { RestaurantMenuModal } from "./components/RestaurantMenuModal";
import { UserProfileView } from "./components/UserProfileView";
import { createAppNotification } from "./components/NotificationsCenter";
import {
  buildNearbyLocalityKitchens,
  CITIES_CONFIG,
  CUISINE_CATEGORIES,
  FOOD_IMAGES,
  getSeedMenuForRestaurant,
  LEGACY_GENERIC_FOOD_IMAGE_SET,
  resolveFoodImageUrl,
  SEED_CATALOG,
  VALID_FOOD_IMAGE_SET
} from "./data/seedCatalog";
import { SEED_DELIVERY_FLEET } from "./data/deliveryFleetSeed";
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  isAbortError,
  OperationType,
  testConnection
} from "./firebase";
import {
  enrichRestaurantWithRealDistance,
  getLocalityCoords,
  getRestaurantCoords
} from "./utils/coordinates";
import {
  computeOrderBillBreakdown,
  DEFAULT_SEED_COUPONS,
  normalizeCouponCode,
  validateCouponForOrder
} from "./utils/couponHelpers";
import {
  buildCartLineId,
  computeCustomizedUnitPrice,
  validateOrderCustomizations
} from "./utils/customizationHelpers";
import {
  OFFER_TIMEOUT_MS,
  isSeededFleetPartnerId,
  rankEligiblePartners,
  resolveOrderPickupAndDropCoords
} from "./utils/dispatchHelpers";
import {
  buildSanitizedOrderPayload,
  canRoleTransitionOrder,
  getOrderStatusMeta,
  isExistingOrderSchemaValid,
  isOrderTerminal
} from "./utils/orderStatus";
import {
  DEFAULT_COMMISSION_CONFIG,
  normalizeCommissionConfig
} from "./utils/paymentSplit";
import { matchRestaurantFuzzy } from "./utils/fuzzySearch";
import { clampNumber, clampString, formatCurrency, sanitizeId } from "./utils/validation";
import {
  buildSanitizedRestaurantPayload,
  isExistingRestaurantSchemaValid,
  isFirestoreTimestampLike
} from "./utils/passwordProvisioning";
function logFirestoreListenerError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email
      })) || []
    },
    operationType,
    path
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
}
const SEED_MENU_BY_RESTAURANT_ID = new Map(
  SEED_CATALOG.map((b) => [b.restaurant.id, b.menuItems])
);
function normalizeRestaurantRecord(raw) {
  return {
    ...raw,
    imageUrl: resolveFoodImageUrl(
      raw.imageUrl,
      `${raw.name} ${raw.featuredDish || ""} ${raw.cuisines || ""}`
    )
  };
}
function normalizeMenuItemRecord(raw) {
  return {
    ...raw,
    imageUrl: resolveFoodImageUrl(
      raw.imageUrl,
      `${raw.name} ${raw.category || ""} ${raw.description || ""}`
    )
  };
}
function mergeFirestoreMenuWithSeed(restaurantId, firestoreItems, deletedIds, regionHint = "Local") {
  const seedItems = SEED_MENU_BY_RESTAURANT_ID.get(restaurantId) || getSeedMenuForRestaurant(restaurantId, regionHint);
  if (firestoreItems.length === 0) return seedItems;
  const seedById = new Map(seedItems.map((s) => [s.id, s]));
  const upgradedFirestoreItems = firestoreItems.map((item) => {
    const seedMatch = seedById.get(item.id);
    if (seedMatch && seedMatch.imageUrl !== item.imageUrl && (!item.imageUrl || LEGACY_GENERIC_FOOD_IMAGE_SET.has(item.imageUrl))) {
      return { ...item, imageUrl: seedMatch.imageUrl };
    }
    return item;
  });
  const existingIds = new Set(upgradedFirestoreItems.map((item) => item.id));
  const merged = [...upgradedFirestoreItems];
  for (const seedItem of seedItems) {
    if (!existingIds.has(seedItem.id) && !deletedIds?.has(seedItem.id)) {
      merged.push(seedItem);
    }
  }
  return merged;
}
function getTimestampSeconds(val) {
  if (!val) return 0;
  if (typeof val === "object" && val !== null && "seconds" in val) {
    return Number(val.seconds) || 0;
  }
  return 0;
}
function resolveRoleHomeView(role, isAdminFlag) {
  if (isAdminFlag || role === "admin" || role === "restaurant") {
    return "admin";
  }
  if (role === "delivery_partner") {
    return "delivery";
  }
  return "discover";
}
function formatFirebaseAuthError(err) {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code || "") : "";
  switch (code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Switch to Login or sign in with Google.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/weak-password":
      return "Please choose a password with at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled in Firebase Authentication yet. Enable the Email/Password provider in Firebase Console (Authentication -> Sign-in method), or use Google sign-in below.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in popup was closed before completing.";
    case "auth/popup-blocked":
      return "Sign-in popup was blocked by your browser. Please allow popups or use Email & Password.";
    case "auth/unauthorized-domain":
      return `Google Sign-In is not authorized for "${typeof window !== "undefined" ? window.location.hostname : "this domain"}" in Firebase project "${FIREBASE_PROJECT_ID}". Add it in Firebase Console (Authentication -> Settings -> Authorized domains), or use Email & Password login.`;
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    default:
      return err instanceof Error && err.message ? err.message : "Unable to complete authentication. Please try again.";
  }
}
function CravixApp({
  mapsEnabled,
  quotaExceeded
}) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [accountRole, setAccountRole] = useState("customer");
  const [isAdmin, setIsAdmin] = useState(false);
  const [partnerUsers, setPartnerUsers] = useState([]);
  const [partnerUsersLoading, setPartnerUsersLoading] = useState(false);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [showLanding, setShowLanding] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authProviderNeedsSetup, setAuthProviderNeedsSetup] = useState(false);
  const [authSuspendedMessage, setAuthSuspendedMessage] = useState("");
  const [routePath, setRoutePath] = useState(() =>
    typeof window !== "undefined" ? window.location.pathname || "/" : "/"
  );
  const [currentView, setCurrentView] = useState("discover");
  const navigateToPath = useCallback((nextPath) => {
    const cleanPath = nextPath || "/";
    if (typeof window !== "undefined" && window.location.pathname !== cleanPath) {
      window.history.pushState({}, "", cleanPath);
    }
    setRoutePath(cleanPath);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handlePopState = () => {
      setRoutePath(window.location.pathname || "/");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);
  useEffect(() => {
    if ((isAdmin || accountRole === "admin") && currentView === "addresses") {
      setCurrentView("admin");
    }
  }, [isAdmin, accountRole, currentView]);
  const partnerApprovalStatus = useMemo(() => {
    if (isAdmin || accountRole === "admin") return "approved";
    if (accountRole === "restaurant" || accountRole === "delivery_partner") {
      const raw = userProfile?.partnerApprovalStatus;
      if (raw === "approved" || raw === "rejected" || raw === "pending") {
        return raw;
      }
      return "pending";
    }
    return "not_required";
  }, [isAdmin, accountRole, userProfile?.partnerApprovalStatus]);
  const isApprovedPartner = useMemo(() => {
    if (isAdmin || accountRole === "admin") return true;
    if (accountRole === "restaurant" || accountRole === "delivery_partner") {
      return partnerApprovalStatus === "approved";
    }
    return false;
  }, [isAdmin, accountRole, partnerApprovalStatus]);
  const [theme, setTheme] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("cravix_theme") || window.localStorage.getItem("zaikadash_theme");
      if (saved === "dark" || saved === "light") return saved;
      if (document.documentElement.classList.contains("dark")) return "dark";
    }
    return "light";
  });
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("cravix_theme", next);
      } catch {
      }
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  const [location, setLocation] = useState(() => {
    const coords = getLocalityCoords({ city: "Bengaluru", locality: "Indiranagar" });
    return {
      city: "Bengaluru",
      locality: "Indiranagar",
      lat: coords.lat,
      lng: coords.lng
    };
  });
  const [radiusKm, setRadiusKm] = useState(10);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [discoverMode, setDiscoverMode] = useState("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState("all");
  const [pureVegFilter, setPureVegFilter] = useState(false);
  const [topRatedFilter, setTopRatedFilter] = useState(false);
  const [fastDeliveryFilter, setFastDeliveryFilter] = useState(false);
  const [sortBy, setSortBy] = useState(
    "relevance"
  );
  const [restaurants, setRestaurants] = useState(
    () => SEED_CATALOG.map((b) => b.restaurant)
  );
  const [isFirestoreSeeded, setIsFirestoreSeeded] = useState(false);
  const [needsCatalogSync, setNeedsCatalogSync] = useState(true);
  const [menuMap, setMenuMap] = useState(() => {
    const map = {};
    for (const bundle of SEED_CATALOG) {
      map[bundle.restaurant.id] = bundle.menuItems;
    }
    return map;
  });
  const [activeRestaurant, setActiveRestaurant] = useState(null);
  const [activeDishHint, setActiveDishHint] = useState("");
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [reviewsMap, setReviewsMap] = useState({});
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartRestaurant, setCartRestaurant] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [coupons, setCoupons] = useState([]);
  const [commissionConfig, setCommissionConfig] = useState(DEFAULT_COMMISSION_CONFIG);
  const [paymentDistributions, setPaymentDistributions] = useState([]);
  const [paymentTransactions, setPaymentTransactions] = useState([]);
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [addresses, setAddresses] = useState([]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [firestoreChatMessages, setFirestoreChatMessages] = useState([]);
  const [guestChatMessages, setGuestChatMessages] = useState([]);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [deliveryPartners, setDeliveryPartners] = useState([]);
  const [gpsStatus, setGpsStatus] = useState("");
  const [toast, setToast] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [accountActivityLogs, setAccountActivityLogs] = useState([]);
  const [statusNotifications, setStatusNotifications] = useState([]);
  const [focusedOrderId, setFocusedOrderId] = useState(null);
  const [orderSuccessInfo, setOrderSuccessInfo] = useState(null);
  const prevOrderStatusRef = useRef(/* @__PURE__ */ new Map());
  const prevOrderOfferRef = useRef(/* @__PURE__ */ new Map());
  const deliveryPartnersRef = useRef([]);
  const timeoutEscalatingRef = useRef(/* @__PURE__ */ new Set());
  const lastGpsPushRef = useRef({ ts: 0, lat: null, lng: null });
  const ordersHydratedRef = useRef(false);
  const autoSeededRef = useRef(false);
  const couponsSeededRef = useRef(false);
  const fleetSeededRef = useRef(false);
  const catalogSeedingInFlightRef = useRef(false);
  const fleetSeedingInFlightRef = useRef(false);
  const registeringRef = useRef(false);
  const deletedMenuIdsRef = useRef(/* @__PURE__ */ new Set());
  const syncedApprovedRidersRef = useRef(/* @__PURE__ */ new Set());
  const ownedRestaurantIdsRef = useRef(/* @__PURE__ */ new Set());
  const authSeqRef = useRef(0);
  useEffect(() => {
    deliveryPartnersRef.current = deliveryPartners;
  }, [deliveryPartners]);
  const ownedRestaurantIds = useMemo(
    () => new Set(restaurants.filter((r) => user?.uid && r.ownerId === user.uid).map((r) => r.id)),
    [restaurants, user?.uid]
  );
  useEffect(() => {
    ownedRestaurantIdsRef.current = ownedRestaurantIds;
  }, [ownedRestaurantIds]);
  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => curr === msg ? null : curr);
    }, 3500);
  }, []);
  const dismissStatusNotification = useCallback((notificationId) => {
    setStatusNotifications((prev) => prev.filter((n) => n.id !== notificationId));
  }, []);
  const dismissAllStatusNotifications = useCallback(() => {
    setStatusNotifications([]);
  }, []);
  const handleTrackFromNotification = useCallback(
    (orderId, notificationId) => {
      const targetNotif = statusNotifications.find((n) => n.id === notificationId);
      const nextView = targetNotif?.targetView || "orders";
      setActiveRestaurant(null);
      setCartOpen(false);
      setAssistantOpen(false);
      setFocusedOrderId(orderId);
      setCurrentView(nextView);
      setStatusNotifications((prev) => prev.filter((n) => n.id !== notificationId));
    },
    [statusNotifications]
  );
  useEffect(() => {
    testConnection();
  }, []);
  const checkAdminStatus = useCallback(async (firebaseUser) => {
    if (Boolean(firebaseUser.emailVerified) && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
      return true;
    }
    try {
      const claimSnap = await getDoc(doc(db, "system", "adminClaim"));
      if (claimSnap.exists()) {
        const claimedUid = String(claimSnap.data().adminUid || "");
        if (claimedUid) {
          return claimedUid === firebaseUser.uid;
        }
      }
    } catch {
    }
    try {
      const adminSnap = await getDoc(doc(db, "admins", firebaseUser.uid));
      if (adminSnap.exists()) {
        return true;
      }
    } catch {
    }
    return false;
  }, []);
  useEffect(() => {
    let unmounted = false;
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      const seq = ++authSeqRef.current;
      const isCurrent = () => !unmounted && seq === authSeqRef.current;
      setUser(firebaseUser);
      if (!firebaseUser) {
        setIsAdmin(false);
        setUserProfile(null);
        setAccountRole("customer");
        setNeedsRegistration(false);
        setOrders([]);
        setDeliveryPartners([]);
        setGpsStatus("");
        setCoupons([]);
        setPaymentDistributions([]);
        setPaymentTransactions([]);
        setCommissionConfig(DEFAULT_COMMISSION_CONFIG);
        setAddresses([]);
        setNotifications([]);
        setSupportTickets([]);
        setAccountActivityLogs([]);
        setStatusNotifications([]);
        setFocusedOrderId(null);
        prevOrderStatusRef.current = /* @__PURE__ */ new Map();
        prevOrderOfferRef.current = /* @__PURE__ */ new Map();
        ordersHydratedRef.current = false;
        couponsSeededRef.current = false;
        setShowLanding(true);
        setCurrentView("discover");
        setAuthReady(true);
        return;
      }
      if (registeringRef.current) {
        setAuthReady(true);
        return;
      }
      const adminFlag = await checkAdminStatus(firebaseUser);
      if (!isCurrent()) return;
      const userRef = doc(db, "users", firebaseUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (!isCurrent()) return;
        if (adminFlag && Boolean(firebaseUser.emailVerified) && (!snap.exists() || !snap.data().accountRole)) {
          const batch = writeBatch(db);
          const claimRef = doc(db, "system", "adminClaim");
          try {
            const claimSnap = await getDoc(claimRef);
            if (!isCurrent()) return;
            if (!claimSnap.exists() && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
              batch.set(claimRef, {
                adminUid: firebaseUser.uid,
                claimedAt: serverTimestamp()
              });
            }
          } catch {
          }
          const adminName = clampString(
            firebaseUser.displayName || "Platform Admin",
            100
          );
          const adminFields = {
            displayName: adminName,
            photoUrl: clampString(firebaseUser.photoURL || "", 500),
            savedCity: "Bengaluru",
            savedLocality: "Indiranagar",
            accountRole: "admin"
          };
          if (snap.exists()) {
            batch.update(userRef, {
              ...adminFields,
              updatedAt: serverTimestamp()
            });
          } else {
            batch.set(userRef, {
              uid: firebaseUser.uid,
              ...adminFields,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          }
          await batch.commit();
          if (!isCurrent()) return;
          const adminProfile = {
            uid: firebaseUser.uid,
            ...adminFields
          };
          setIsAdmin(true);
          setUserProfile(adminProfile);
          setAccountRole("admin");
          setNeedsRegistration(false);
          const adminInitCoords = getLocalityCoords({ city: "Bengaluru", locality: "Indiranagar" });
          setLocation({
            city: "Bengaluru",
            locality: "Indiranagar",
            lat: adminInitCoords.lat,
            lng: adminInitCoords.lng
          });
          setCurrentView("admin");
          setShowLanding(false);
          setAuthReady(true);
          return;
        }
        if (snap.exists()) {
          const data = snap.data();
          if (!adminFlag && data.accountStatus === "suspended") {
            setAuthSuspendedMessage("Your account has been suspended by Cravix Super Admin. Contact support for assistance.");
            await signOut(auth);
            return;
          }
          setAuthSuspendedMessage("");
          if (data.accountRole) {
            const effectiveAdmin = adminFlag || data.accountRole === "admin";
            const effectiveRole = effectiveAdmin ? "admin" : data.accountRole;
            setIsAdmin(effectiveAdmin);
            setUserProfile(data);
            setAccountRole(effectiveRole);
            setNeedsRegistration(false);
            if (!effectiveAdmin && data.mustChangePassword !== true) {
              updateDoc(userRef, {
                lastLoginAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              }).catch(() => {});
            }
            if (data.savedCity && data.savedLocality) {
              const savedCoords = getLocalityCoords({
                city: String(data.savedCity),
                locality: String(data.savedLocality)
              });
              setLocation({
                city: String(data.savedCity),
                locality: String(data.savedLocality),
                lat: savedCoords.lat,
                lng: savedCoords.lng
              });
            }
            setCurrentView(resolveRoleHomeView(effectiveRole, effectiveAdmin));
            setShowLanding(false);
          } else {
            setIsAdmin(adminFlag);
            setUserProfile(data);
            setNeedsRegistration(true);
            setShowLanding(true);
          }
        } else {
          setIsAdmin(adminFlag);
          setUserProfile(null);
          setNeedsRegistration(true);
          setShowLanding(true);
        }
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
      if (isCurrent()) {
        setAuthReady(true);
      }
    });
    return () => {
      unmounted = true;
      unsub();
    };
  }, [checkAdminStatus]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) return;
    let cancelled = false;
    const userPath = `users/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        if (cancelled || !snap.exists()) return;
        const data = snap.data();
        setUserProfile(data);
        if (data.accountRole && !isAdmin) {
          setAccountRole(data.accountRole);
        }
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.GET, userPath);
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration, isAdmin]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration || !isAdmin) {
      setPartnerUsers([]);
      setPartnerUsersLoading(false);
      return;
    }
    let cancelled = false;
    setPartnerUsersLoading(true);
    const unsub = onSnapshot(
      collection(db, "users"),
      (snap) => {
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .filter((u) => u.accountRole === "restaurant" || u.accountRole === "delivery_partner");
        setPartnerUsers(list);
        setPartnerUsersLoading(false);
      },
      (err) => {
        setPartnerUsersLoading(false);
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "users");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration, isAdmin]);
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    const mergeWithMissingSeedCatalog = (firestoreList) => {
      const existingIds = new Set(firestoreList.map((r) => r.id));
      const missingSeeds = SEED_CATALOG.filter(
        (b) => !existingIds.has(b.restaurant.id)
      ).map((b) => b.restaurant);
      return [...firestoreList, ...missingSeeds];
    };
    const syncSnapshotMetadata = (firestoreList) => {
      const firestoreById = new Map(firestoreList.map((r) => [r.id, r]));
      setNeedsCatalogSync(
        SEED_CATALOG.some((b) => {
          const existing = firestoreById.get(b.restaurant.id);
          return (
            !existing ||
            (!existing.email && !existing.accountEmail) ||
            typeof existing.distanceKm !== "number" ||
            existing.distanceKm < 0.1 ||
            existing.distanceKm > 50
          );
        })
      );
      setIsFirestoreSeeded(firestoreList.length > 0);
    };
    if (!user) {
      getDocs(collection(db, "restaurants")).then((snap) => {
        if (cancelled) return;
        if (!snap.empty) {
          const list = snap.docs.map(
            (d) => normalizeRestaurantRecord({
              id: d.id,
              isFromFirestore: true,
              ...d.data()
            })
          );
          syncSnapshotMetadata(list);
          setRestaurants(mergeWithMissingSeedCatalog(list));
        } else {
          setNeedsCatalogSync(true);
          setIsFirestoreSeeded(false);
        }
      }).catch(() => {
      });
      return () => {
        cancelled = true;
      };
    }
    const unsub = onSnapshot(
      collection(db, "restaurants"),
      (snap) => {
        if (cancelled) return;
        if (!snap.empty) {
          const list = snap.docs.map(
            (d) => normalizeRestaurantRecord({
              id: d.id,
              isFromFirestore: true,
              ...d.data()
            })
          );
          syncSnapshotMetadata(list);
          setRestaurants(mergeWithMissingSeedCatalog(list));
        } else {
          setNeedsCatalogSync(true);
          setIsFirestoreSeeded(false);
        }
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "restaurants");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user]);
  const seedCatalogToFirestore = useCallback(async (silent = false) => {
    const isSilent = silent === true;
    if (!user?.uid || !isAdmin || catalogSeedingInFlightRef.current) return;
    catalogSeedingInFlightRef.current = true;
    try {
      const existingSnap = await getDocs(collection(db, "restaurants"));
      const existingRestMap = new Map(
        existingSnap.docs.map((d) => [d.id, d.data()])
      );
      const missingBundles = SEED_CATALOG.filter((b) => !existingRestMap.has(b.restaurant.id));
      const existingBundles = SEED_CATALOG.filter((b) => existingRestMap.has(b.restaurant.id));
      const existingMenusByRestId = /* @__PURE__ */ new Map();
      for (let i = 0; i < existingBundles.length; i += 15) {
        const chunk = existingBundles.slice(i, i + 15);
        await Promise.all(
          chunk.map(async (b) => {
            const menuSnap = await getDocs(collection(db, "restaurants", b.restaurant.id, "menuItems"));
            existingMenusByRestId.set(
              b.restaurant.id,
              new Map(
                menuSnap.docs.map((d) => [d.id, d.data()])
              )
            );
          })
        );
      }
      let currentBatch = writeBatch(db);
      let batchOps = 0;
      let batchRestaurantIds = /* @__PURE__ */ new Set();
      let totalWrites = 0;
      const flushBatchIfNeeded = async (force = false) => {
        if (batchOps >= 75 || batchRestaurantIds.size >= 10 || (force && batchOps > 0)) {
          await currentBatch.commit();
          currentBatch = writeBatch(db);
          batchOps = 0;
          batchRestaurantIds = /* @__PURE__ */ new Set();
        }
      };
      for (const bundle of SEED_CATALOG) {
        const restRef = doc(db, "restaurants", bundle.restaurant.id);
        const existingRest = existingRestMap.get(bundle.restaurant.id);
        if (!existingRest) {
          const { id: _rId, ...restFields } = bundle.restaurant;
          currentBatch.set(restRef, {
            ...restFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          batchOps += 1;
          batchRestaurantIds.add(bundle.restaurant.id);
          totalWrites += 1;
          for (const item of bundle.menuItems) {
            if (batchOps >= 75 || batchRestaurantIds.size >= 10) {
              await flushBatchIfNeeded(true);
            }
            const itemRef = doc(db, "restaurants", bundle.restaurant.id, "menuItems", item.id);
            const { id: _iId, ...itemFields } = item;
            currentBatch.set(itemRef, {
              ...itemFields,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
            batchOps += 1;
            batchRestaurantIds.add(bundle.restaurant.id);
            totalWrites += 1;
          }
          await flushBatchIfNeeded();
        } else {
          const targetLat = bundle.restaurant.lat;
          const targetLng = bundle.restaurant.lng;
          const schemaValid = isExistingRestaurantSchemaValid(existingRest);
          const needsEmailBackfill = !existingRest.email && !existingRest.accountEmail && Boolean(bundle.restaurant.email);
          const needsDistanceFix = typeof existingRest.distanceKm !== "number" || existingRest.distanceKm < 0.1 || existingRest.distanceKm > 50;
          const needsCatalogUpdate = !existingRest.imageUrl || !VALID_FOOD_IMAGE_SET.has(existingRest.imageUrl) || existingRest.name !== bundle.restaurant.name || existingRest.locality !== bundle.restaurant.locality || existingRest.cuisines !== bundle.restaurant.cuisines || Number(existingRest.costForTwo || 0) > bundle.restaurant.costForTwo || existingRest.offerText !== bundle.restaurant.offerText || typeof existingRest.lat !== "number" || typeof existingRest.lng !== "number" || typeof targetLat === "number" && Math.abs(existingRest.lat - targetLat) > 0.02 || typeof targetLng === "number" && Math.abs(existingRest.lng - targetLng) > 0.02;
          if (!schemaValid || needsCatalogUpdate || needsEmailBackfill || needsDistanceFix) {
            const safeDistanceKm = Math.max(0.1, Math.min(50, Number(bundle.restaurant.distanceKm) || 1.8));
            if (schemaValid) {
              const updatePayload = {
                ...(needsCatalogUpdate ? {
                  name: bundle.restaurant.name,
                  locality: bundle.restaurant.locality,
                  imageUrl: bundle.restaurant.imageUrl,
                  cuisines: bundle.restaurant.cuisines,
                  costForTwo: bundle.restaurant.costForTwo,
                  offerText: bundle.restaurant.offerText,
                  ...typeof targetLat === "number" && typeof targetLng === "number" ? {
                    lat: targetLat,
                    lng: targetLng,
                    distanceKm: safeDistanceKm
                  } : {}
                } : {}),
                ...(needsDistanceFix ? { distanceKm: safeDistanceKm } : {}),
                ...(!existingRest.email && bundle.restaurant.email ? { email: bundle.restaurant.email } : {}),
                ...(!existingRest.accountEmail && bundle.restaurant.accountEmail ? { accountEmail: bundle.restaurant.accountEmail } : {}),
                updatedAt: serverTimestamp()
              };
              currentBatch.update(restRef, updatePayload);
            } else {
              const mergedRest = buildSanitizedRestaurantPayload(
                {
                  ...existingRest,
                  ...(needsCatalogUpdate ? {
                    name: bundle.restaurant.name,
                    locality: bundle.restaurant.locality,
                    imageUrl: bundle.restaurant.imageUrl,
                    cuisines: bundle.restaurant.cuisines,
                    costForTwo: bundle.restaurant.costForTwo,
                    offerText: bundle.restaurant.offerText,
                    ...(typeof targetLat === "number" && typeof targetLng === "number" ? {
                      lat: targetLat,
                      lng: targetLng
                    } : {})
                  } : {}),
                  distanceKm: needsCatalogUpdate || needsDistanceFix ? safeDistanceKm : existingRest.distanceKm,
                  ...(!existingRest.email && bundle.restaurant.email ? { email: bundle.restaurant.email } : {}),
                  ...(!existingRest.accountEmail && bundle.restaurant.accountEmail ? { accountEmail: bundle.restaurant.accountEmail } : {})
                },
                {
                  createdAt: isFirestoreTimestampLike(existingRest.createdAt) ? existingRest.createdAt : serverTimestamp(),
                  updatedAt: serverTimestamp()
                }
              );
              currentBatch.set(restRef, mergedRest);
            }
            batchOps += 1;
            batchRestaurantIds.add(bundle.restaurant.id);
            totalWrites += 1;
            await flushBatchIfNeeded();
          }
          const existingMenuItems = existingMenusByRestId.get(bundle.restaurant.id) || /* @__PURE__ */ new Map();
          for (const item of bundle.menuItems) {
            const existingItem = existingMenuItems.get(item.id);
            const itemRef = doc(db, "restaurants", bundle.restaurant.id, "menuItems", item.id);
            if (!existingItem) {
              if (batchOps >= 75 || batchRestaurantIds.size >= 10) {
                await flushBatchIfNeeded(true);
              }
              const { id: _iId, ...itemFields } = item;
              currentBatch.set(itemRef, {
                ...itemFields,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              });
              batchOps += 1;
              batchRestaurantIds.add(bundle.restaurant.id);
              totalWrites += 1;
              await flushBatchIfNeeded();
            } else {
              const existingPrice = Number(existingItem.price) || 0;
              const existingImg = typeof existingItem.imageUrl === "string" ? existingItem.imageUrl.trim() : "";
              const needsPriceDrop = existingPrice > item.price;
              const needsImageUpgrade = !existingImg || !VALID_FOOD_IMAGE_SET.has(existingImg) || LEGACY_GENERIC_FOOD_IMAGE_SET.has(existingImg) && existingImg !== item.imageUrl;
              const itemSchemaValid =
                existingItem.restaurantId === bundle.restaurant.id &&
                isFirestoreTimestampLike(existingItem.createdAt) &&
                typeof existingItem.name === "string" &&
                typeof existingItem.category === "string" &&
                typeof existingItem.description === "string" &&
                typeof existingItem.price === "number" &&
                existingItem.price >= 1 &&
                typeof existingItem.isVeg === "boolean" &&
                typeof existingItem.isBestseller === "boolean" &&
                typeof existingItem.isAvailable === "boolean" &&
                typeof existingItem.rating === "number" &&
                Boolean(existingImg);
              if (!itemSchemaValid || needsPriceDrop || needsImageUpgrade) {
                if (batchOps >= 75 || batchRestaurantIds.size >= 10) {
                  await flushBatchIfNeeded(true);
                }
                if (itemSchemaValid) {
                  currentBatch.update(itemRef, {
                    ...needsPriceDrop ? { price: item.price } : {},
                    ...needsImageUpgrade ? { imageUrl: item.imageUrl } : {},
                    updatedAt: serverTimestamp()
                  });
                } else {
                  const { id: _iId, ...itemFields } = item;
                  currentBatch.set(itemRef, {
                    ...itemFields,
                    price: needsPriceDrop || existingPrice < 1 ? item.price : existingPrice,
                    imageUrl: needsImageUpgrade ? item.imageUrl : existingImg,
                    createdAt: isFirestoreTimestampLike(existingItem.createdAt) ? existingItem.createdAt : serverTimestamp(),
                    updatedAt: serverTimestamp()
                  });
                }
                batchOps += 1;
                batchRestaurantIds.add(bundle.restaurant.id);
                totalWrites += 1;
                await flushBatchIfNeeded();
              }
            }
          }
        }
      }
      await flushBatchIfNeeded(true);
      if (user?.uid) {
        const couponSnap = await getDocs(collection(db, "coupons"));
        const existingCouponIds = new Set(couponSnap.docs.map((d) => d.id));
        const missingCoupons = DEFAULT_SEED_COUPONS.filter((c) => !existingCouponIds.has(c.code));
        if (missingCoupons.length > 0) {
          const cBatch = writeBatch(db);
          for (const c of missingCoupons) {
            cBatch.set(doc(db, "coupons", c.code), {
              ...c,
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          }
          await cBatch.commit();
        }
      }
      setIsFirestoreSeeded(true);
      setNeedsCatalogSync(false);
      if (totalWrites === 0) {
        if (!isSilent) {
          showToast("All 28 states & UTs partner kitchens are already synced.");
        }
        return;
      }
      showToast(
        missingBundles.length > 0 ? `Synced ${missingBundles.length} pan-India partner kitchens to MongoDB.` : "Refreshed pan-India partner kitchens & dishes across MongoDB."
      );
    } catch (err) {
      if (isAbortError(err)) return;
      if (isSilent) {
        console.warn("Background catalog sync deferred:", err);
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, "restaurants");
    } finally {
      catalogSeedingInFlightRef.current = false;
    }
  }, [isAdmin, showToast, user?.uid]);
  const seedDefaultCoupons = useCallback(async (silent = false) => {
    if (!user || !isAdmin) return;
    try {
      const existingSnap = await getDocs(collection(db, "coupons"));
      const existingCodes = new Set(existingSnap.docs.map((d) => d.id));
      const missing = DEFAULT_SEED_COUPONS.filter((c) => !existingCodes.has(c.code));
      if (missing.length === 0) {
        if (!silent) showToast("Starter coupons are already synced in MongoDB.");
        return;
      }
      const batch = writeBatch(db);
      for (const coupon of missing) {
        batch.set(doc(db, "coupons", coupon.code), {
          ...coupon,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      await batch.commit();
      if (!silent) {
        showToast(`Seeded ${missing.length} starter coupon${missing.length === 1 ? "" : "s"} to MongoDB.`);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        if (silent) {
          console.warn("Background coupon sync deferred:", err);
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, "coupons");
      }
    }
  }, [user, isAdmin, showToast]);
  const seedDeliveryFleetToFirestore = useCallback(async (silent = false) => {
    if (!user || !isAdmin || fleetSeedingInFlightRef.current) return 0;
    fleetSeedingInFlightRef.current = true;
    try {
      const existingSnap = await getDocs(collection(db, "deliveryPartners"));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const missing = SEED_DELIVERY_FLEET.filter((p) => !existingIds.has(p.uid));
      if (missing.length === 0) {
        if (!silent) {
          showToast(`All ${SEED_DELIVERY_FLEET.length} pan-India delivery partners are already active.`);
        }
        return 0;
      }
      const nowIso = new Date().toISOString();
      const CHUNK_SIZE = 80;
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        const chunk = missing.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const partner of chunk) {
          batch.set(doc(db, "deliveryPartners", partner.uid), {
            ...partner,
            locationUpdatedAt: nowIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
        await batch.commit();
      }
      showToast(`Deployed ${missing.length} delivery partners across all Cravix cities & localities.`);
      return missing.length;
    } catch (err) {
      if (!isAbortError(err)) {
        if (silent) {
          console.warn("Background delivery fleet sync deferred:", err);
          return 0;
        }
        handleFirestoreError(err, OperationType.WRITE, "deliveryPartners");
      }
      return 0;
    } finally {
      fleetSeedingInFlightRef.current = false;
    }
  }, [user, isAdmin, showToast]);
  useEffect(() => {
    if (!authReady || !isAdmin || autoSeededRef.current) return;
    if (!isFirestoreSeeded || needsCatalogSync) {
      autoSeededRef.current = true;
      void seedCatalogToFirestore(true);
    }
  }, [authReady, isAdmin, isFirestoreSeeded, needsCatalogSync, seedCatalogToFirestore]);
  useEffect(() => {
    if (!authReady || !user || !isAdmin || couponsSeededRef.current) return;
    couponsSeededRef.current = true;
    void seedDefaultCoupons(true);
  }, [authReady, user, isAdmin, seedDefaultCoupons]);
  useEffect(() => {
    if (!authReady || !user || !isAdmin || fleetSeededRef.current) return;
    fleetSeededRef.current = true;
    void seedDeliveryFleetToFirestore(true);
  }, [authReady, user, isAdmin, seedDeliveryFleetToFirestore]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) return;
    setOrdersLoading(true);
    ordersHydratedRef.current = false;
    prevOrderStatusRef.current = /* @__PURE__ */ new Map();
    prevOrderOfferRef.current = /* @__PURE__ */ new Map();
    const sortOrders = (list) => list.sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
    const applyOrdersSnapshot = (list, readyToTrackDiff) => {
      const sorted = sortOrders(list);
      if (!readyToTrackDiff) {
        setOrders(sorted);
        setOrdersLoading(false);
        return;
      }
      if (!ordersHydratedRef.current) {
        const initialStatuses = /* @__PURE__ */ new Map();
        const initialOffers = /* @__PURE__ */ new Map();
        for (const ord of sorted) {
          initialStatuses.set(ord.id, ord.status);
          initialOffers.set(ord.id, {
            pendingOfferRiderUid: ord.pendingOfferRiderUid || "",
            assignmentStatus: ord.assignmentStatus || "unassigned"
          });
        }
        prevOrderStatusRef.current = initialStatuses;
        prevOrderOfferRef.current = initialOffers;
        ordersHydratedRef.current = true;
        setOrders(sorted);
        setOrdersLoading(false);
        return;
      }
      const prevMap = prevOrderStatusRef.current;
      const prevOfferMap = prevOrderOfferRef.current;
      const nextMap = /* @__PURE__ */ new Map();
      const nextOfferMap = /* @__PURE__ */ new Map();
      const newAlerts = [];
      const isPartnerAccount = isAdmin || accountRole === "restaurant" || accountRole === "delivery_partner";
      for (const ord of sorted) {
        nextMap.set(ord.id, ord.status);
        nextOfferMap.set(ord.id, {
          pendingOfferRiderUid: ord.pendingOfferRiderUid || "",
          assignmentStatus: ord.assignmentStatus || "unassigned"
        });
        const prevStatus = prevMap.get(ord.id);
        const prevOffer = prevOfferMap.get(ord.id);
        if (
          accountRole === "delivery_partner" &&
          isApprovedPartner &&
          ord.status === "finding_partner" &&
          ord.pendingOfferRiderUid === user.uid &&
          !ord.riderUid &&
          prevOffer?.pendingOfferRiderUid !== user.uid
        ) {
          newAlerts.push({
            id: `notif_offer_${ord.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            orderId: ord.id,
            restaurantName: ord.restaurantName,
            previousStatus: prevStatus || null,
            nextStatus: "finding_partner",
            customHeadline: "New Delivery Request! 30s to Accept",
            customSubtitle: `${ord.restaurantLocality} \u2192 ${ord.deliveryCity} \xB7 Respond before timer expires`,
            ctaLabel: "Respond Now",
            targetView: "delivery",
            etaMinutes: Number(ord.etaMinutes || 0),
            riderName: "",
            totalAmount: Number(ord.totalAmount || 0),
            createdAtMs: Date.now()
          });
        } else if (
          isAdmin &&
          ord.status === "finding_partner" &&
          ord.assignmentStatus === "no_partner_available" &&
          prevOffer?.assignmentStatus !== "no_partner_available"
        ) {
          newAlerts.push({
            id: `notif_nopartner_${ord.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            orderId: ord.id,
            restaurantName: ord.restaurantName,
            previousStatus: prevStatus || null,
            nextStatus: "finding_partner",
            customHeadline: "No Delivery Partner Available",
            customSubtitle: "Auto-dispatch exhausted nearby riders \xB7 Manual assign needed",
            ctaLabel: "Assign Partner",
            targetView: "admin",
            etaMinutes: Number(ord.etaMinutes || 0),
            riderName: "",
            totalAmount: Number(ord.totalAmount || 0),
            createdAtMs: Date.now()
          });
        } else if (prevStatus && prevStatus !== ord.status) {
          newAlerts.push({
            id: `notif_${ord.id}_${ord.status}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            orderId: ord.id,
            restaurantName: ord.restaurantName,
            previousStatus: prevStatus,
            nextStatus: ord.status,
            etaMinutes: Number(ord.etaMinutes || 0),
            riderName: ord.riderName || "",
            totalAmount: Number(ord.totalAmount || 0),
            createdAtMs: Date.now()
          });
        } else if (!prevStatus && isPartnerAccount && ord.userId !== user.uid) {
          newAlerts.push({
            id: `notif_${ord.id}_${ord.status}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            orderId: ord.id,
            restaurantName: ord.restaurantName,
            previousStatus: null,
            nextStatus: ord.status,
            etaMinutes: Number(ord.etaMinutes || 0),
            riderName: ord.riderName || "",
            totalAmount: Number(ord.totalAmount || 0),
            createdAtMs: Date.now()
          });
        }
      }
      prevOrderStatusRef.current = nextMap;
      prevOrderOfferRef.current = nextOfferMap;
      if (newAlerts.length > 0) {
        setStatusNotifications((prev) => [...newAlerts, ...prev].slice(0, 6));
      }
      setOrders(sorted);
      setOrdersLoading(false);
    };
    if (isAdmin || accountRole === "admin") {
      const unsub2 = onSnapshot(
        collection(db, "orders"),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...d.data()
          }));
          applyOrdersSnapshot(list, true);
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      return () => unsub2();
    }
    if (accountRole === "restaurant" && isApprovedPartner) {
      const buckets = {
        owned: /* @__PURE__ */ new Map(),
        personal: /* @__PURE__ */ new Map()
      };
      const seenBuckets = /* @__PURE__ */ new Set();
      const syncMerged = (bucketKey) => {
        seenBuckets.add(bucketKey);
        const merged = /* @__PURE__ */ new Map();
        buckets.personal.forEach((o, id) => merged.set(id, o));
        buckets.owned.forEach((o, id) => merged.set(id, o));
        applyOrdersSnapshot(Array.from(merged.values()), seenBuckets.size >= 2);
      };
      const unsubOwned = onSnapshot(
        query(collection(db, "orders"), where("restaurantOwnerId", "==", user.uid)),
        (snap) => {
          buckets.owned = new Map(
            snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }])
          );
          syncMerged("owned");
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      const unsubPersonal = onSnapshot(
        query(collection(db, "orders"), where("userId", "==", user.uid)),
        (snap) => {
          buckets.personal = new Map(
            snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }])
          );
          syncMerged("personal");
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      return () => {
        unsubOwned();
        unsubPersonal();
      };
    }
    if (accountRole === "delivery_partner" && isApprovedPartner) {
      const buckets = {
        dispatch: /* @__PURE__ */ new Map(),
        assigned: /* @__PURE__ */ new Map(),
        personal: /* @__PURE__ */ new Map()
      };
      const seenBuckets = /* @__PURE__ */ new Set();
      const syncMerged = (bucketKey) => {
        seenBuckets.add(bucketKey);
        const merged = /* @__PURE__ */ new Map();
        buckets.personal.forEach((o, id) => merged.set(id, o));
        buckets.assigned.forEach((o, id) => merged.set(id, o));
        buckets.dispatch.forEach((o, id) => merged.set(id, o));
        applyOrdersSnapshot(Array.from(merged.values()), seenBuckets.size >= 3);
      };
      const unsubDispatch = onSnapshot(
        query(
          collection(db, "orders"),
          where("status", "in", [
            "confirmed",
            "finding_partner",
            "partner_assigned",
            "partner_reached",
            "preparing",
            "ready_for_pickup",
            "picked_up",
            "out_for_delivery"
          ])
        ),
        (snap) => {
          buckets.dispatch = new Map(
            snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }])
          );
          syncMerged("dispatch");
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      const unsubAssigned = onSnapshot(
        query(collection(db, "orders"), where("riderUid", "==", user.uid)),
        (snap) => {
          buckets.assigned = new Map(
            snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }])
          );
          syncMerged("assigned");
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      const unsubPersonal = onSnapshot(
        query(collection(db, "orders"), where("userId", "==", user.uid)),
        (snap) => {
          buckets.personal = new Map(
            snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }])
          );
          syncMerged("personal");
        },
        (err) => {
          setOrdersLoading(false);
          if (isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "orders");
        }
      );
      return () => {
        unsubDispatch();
        unsubAssigned();
        unsubPersonal();
      };
    }
    const unsub = onSnapshot(
      query(collection(db, "orders"), where("userId", "==", user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        applyOrdersSnapshot(list, true);
      },
      (err) => {
        setOrdersLoading(false);
        if (isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "orders");
      }
    );
    return () => unsub();
  }, [authReady, user, isAdmin, accountRole, isApprovedPartner, needsRegistration]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) {
      setCommissionConfig(DEFAULT_COMMISSION_CONFIG);
      return;
    }
    let cancelled = false;
    const unsub = onSnapshot(
      doc(db, "system", "commissionConfig"),
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setCommissionConfig(normalizeCommissionConfig(snap.data()));
        } else {
          setCommissionConfig(DEFAULT_COMMISSION_CONFIG);
        }
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.GET, "system/commissionConfig");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) {
      setCoupons([]);
      return;
    }
    let cancelled = false;
    const couponsQuery = isAdmin || accountRole === "admin"
      ? collection(db, "coupons")
      : query(collection(db, "coupons"), where("isActive", "==", true));
    const unsub = onSnapshot(
      couponsQuery,
      (snap) => {
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...d.data()
          }))
          .sort((a, b) => String(a.code || a.id).localeCompare(String(b.code || b.id)));
        setCoupons(list);
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "coupons");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, isAdmin, accountRole, needsRegistration]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) {
      setPaymentDistributions([]);
      setPaymentTransactions([]);
      setPayoutsLoading(false);
      return;
    }
    const isPartnerOrAdmin = isAdmin || accountRole === "admin" || ((accountRole === "restaurant" || accountRole === "delivery_partner") && isApprovedPartner);
    if (!isPartnerOrAdmin) {
      setPaymentDistributions([]);
      setPaymentTransactions([]);
      setPayoutsLoading(false);
      return;
    }
    let cancelled = false;
    setPayoutsLoading(true);
    const sortByCreatedDesc = (list) => [...list].sort(
      (a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt)
    );
    if (isAdmin || accountRole === "admin") {
      let distReady = false;
      let txReady = false;
      const doneIfReady = () => {
        if (distReady && txReady) setPayoutsLoading(false);
      };
      const unsubDist = onSnapshot(
        collection(db, "paymentDistributions"),
        (snap) => {
          if (cancelled) return;
          setPaymentDistributions(
            sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          );
          distReady = true;
          doneIfReady();
        },
        (err) => {
          setPayoutsLoading(false);
          if (cancelled || isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "paymentDistributions");
        }
      );
      const unsubTx = onSnapshot(
        collection(db, "paymentTransactions"),
        (snap) => {
          if (cancelled) return;
          setPaymentTransactions(
            sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          );
          txReady = true;
          doneIfReady();
        },
        (err) => {
          setPayoutsLoading(false);
          if (cancelled || isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "paymentTransactions");
        }
      );
      return () => {
        cancelled = true;
        unsubDist();
        unsubTx();
      };
    }
    if (accountRole === "restaurant") {
      let distReady = false;
      let txReady = false;
      const doneIfReady = () => {
        if (distReady && txReady) setPayoutsLoading(false);
      };
      const unsubDistOwned = onSnapshot(
        query(collection(db, "paymentDistributions"), where("restaurantOwnerId", "==", user.uid)),
        (snap) => {
          if (cancelled) return;
          setPaymentDistributions(
            sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          );
          distReady = true;
          doneIfReady();
        },
        (err) => {
          setPayoutsLoading(false);
          if (cancelled || isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "paymentDistributions");
        }
      );
      const unsubTxOwned = onSnapshot(
        query(collection(db, "paymentTransactions"), where("recipientScope", "==", `restaurant:${user.uid}`)),
        (snap) => {
          if (cancelled) return;
          setPaymentTransactions(
            sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          );
          txReady = true;
          doneIfReady();
        },
        (err) => {
          setPayoutsLoading(false);
          if (cancelled || isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "paymentTransactions");
        }
      );
      return () => {
        cancelled = true;
        unsubDistOwned();
        unsubTxOwned();
      };
    }
    const unsubDeliveryDist = onSnapshot(
      query(collection(db, "paymentDistributions"), where("riderUid", "==", user.uid)),
      (snap) => {
        if (cancelled) return;
        setPaymentDistributions(
          sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        );
        setPayoutsLoading(false);
      },
      (err) => {
        setPayoutsLoading(false);
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "paymentDistributions");
      }
    );
    const unsubDeliveryTx = onSnapshot(
      query(collection(db, "paymentTransactions"), where("recipientScope", "==", `delivery:${user.uid}`)),
      (snap) => {
        if (cancelled) return;
        setPaymentTransactions(
          sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        );
        setPayoutsLoading(false);
      },
      (err) => {
        setPayoutsLoading(false);
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "paymentTransactions");
      }
    );
    return () => {
      cancelled = true;
      unsubDeliveryDist();
      unsubDeliveryTx();
    };
  }, [authReady, user, isAdmin, accountRole, isApprovedPartner, needsRegistration]);
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    const addrPath = `users/${user.uid}/addresses`;
    const unsub = onSnapshot(
      collection(db, addrPath),
      (snap) => {
        if (cancelled) return;
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        setAddresses(list);
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, addrPath);
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user]);
  useEffect(() => {
    if (!authReady || !user) {
      setFirestoreChatMessages([]);
      return;
    }
    let cancelled = false;
    const chatPath = `users/${user.uid}/chatMessages`;
    const unsub = onSnapshot(
      collection(db, chatPath),
      (snap) => {
        if (cancelled) return;
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data()
        })).sort((a, b) => {
          const diff = getTimestampSeconds(a.createdAt) - getTimestampSeconds(b.createdAt);
          if (diff !== 0) return diff;
          return a.id.localeCompare(b.id);
        });
        setFirestoreChatMessages(list);
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, chatPath);
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) {
      setNotifications([]);
      return undefined;
    }
    let cancelled = false;
    const sortDesc = (list) => [...list].sort(
      (a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt)
    );
    if (isAdmin || accountRole === "admin") {
      const unsub = onSnapshot(
        collection(db, "notifications"),
        (snap) => {
          if (cancelled) return;
          setNotifications(sortDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
        },
        (err) => {
          if (cancelled || isAbortError(err)) return;
          logFirestoreListenerError(err, OperationType.LIST, "notifications");
        }
      );
      return () => {
        cancelled = true;
        unsub();
      };
    }
    const personalBucket = { map: new Map() };
    const roleBucket = { map: new Map() };
    const syncMerged = () => {
      if (cancelled) return;
      const combined = new Map();
      personalBucket.map.forEach((v, k) => combined.set(k, v));
      roleBucket.map.forEach((v, k) => {
        if (!v.recipientUid || v.recipientUid === user.uid) {
          combined.set(k, v);
        }
      });
      setNotifications(sortDesc(Array.from(combined.values())));
    };
    const unsubOwn = onSnapshot(
      query(collection(db, "notifications"), where("recipientUid", "==", user.uid)),
      (snap) => {
        personalBucket.map = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
        syncMerged();
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "notifications");
      }
    );
    let unsubRole = null;
    if ((accountRole === "restaurant" || accountRole === "delivery_partner") && isApprovedPartner) {
      unsubRole = onSnapshot(
        query(collection(db, "notifications"), where("recipientRole", "==", accountRole)),
        (snap) => {
          roleBucket.map = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          syncMerged();
        },
        () => {}
      );
    }
    return () => {
      cancelled = true;
      unsubOwn();
      if (unsubRole) unsubRole();
    };
  }, [authReady, user, needsRegistration, isAdmin, accountRole, isApprovedPartner]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration) {
      setSupportTickets([]);
      return undefined;
    }
    let cancelled = false;
    const ticketQuery = isAdmin || accountRole === "admin"
      ? collection(db, "supportTickets")
      : query(collection(db, "supportTickets"), where("userId", "==", user.uid));
    const unsub = onSnapshot(
      ticketQuery,
      (snap) => {
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setSupportTickets(list);
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "supportTickets");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration, isAdmin, accountRole]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration || !isAdmin) {
      setAccountActivityLogs([]);
      return undefined;
    }
    let cancelled = false;
    const unsub = onSnapshot(
      collection(db, "accountActivityLogs"),
      (snap) => {
        if (cancelled) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setAccountActivityLogs(list);
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "accountActivityLogs");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration, isAdmin]);
  const loadMenuForRestaurant = useCallback(
    async (restaurantId) => {
      const regionHint = restaurants.find((r) => r.id === restaurantId)?.locality || location.locality || "Local";
      if (!isFirestoreSeeded) {
        setMenuMap((prev) => ({
          ...prev,
          [restaurantId]: prev[restaurantId] || getSeedMenuForRestaurant(restaurantId, regionHint)
        }));
        return;
      }
      setLoadingMenu(true);
      const path = `restaurants/${restaurantId}/menuItems`;
      try {
        const snap = await getDocs(collection(db, path));
        const items = snap.docs.map(
          (d) => normalizeMenuItemRecord({
            id: d.id,
            ...d.data()
          })
        );
        const mergedItems = mergeFirestoreMenuWithSeed(
          restaurantId,
          items,
          deletedMenuIdsRef.current,
          regionHint
        );
        setMenuMap((prev) => ({
          ...prev,
          [restaurantId]: mergedItems
        }));
      } catch (err) {
        if (isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, path);
      } finally {
        setLoadingMenu(false);
      }
    },
    [isFirestoreSeeded, restaurants, location.locality]
  );
  useEffect(() => {
    if (!activeRestaurant) return;
    let cancelled = false;
    const regionHint = activeRestaurant.locality || location.locality || "Local";
    if (!isFirestoreSeeded || !user) {
      loadMenuForRestaurant(activeRestaurant.id).catch(() => {
      });
      return () => {
        cancelled = true;
      };
    }
    setLoadingMenu(true);
    const path = `restaurants/${activeRestaurant.id}/menuItems`;
    const unsub = onSnapshot(
      collection(db, path),
      (snap) => {
        if (cancelled) return;
        const items = snap.docs.map(
          (d) => normalizeMenuItemRecord({
            id: d.id,
            ...d.data()
          })
        );
        const mergedItems = mergeFirestoreMenuWithSeed(
          activeRestaurant.id,
          items,
          deletedMenuIdsRef.current,
          regionHint
        );
        setMenuMap((prev) => ({
          ...prev,
          [activeRestaurant.id]: mergedItems
        }));
        setLoadingMenu(false);
      },
      (err) => {
        setLoadingMenu(false);
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, path);
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeRestaurant, isFirestoreSeeded, user, location.locality, loadMenuForRestaurant]);
  useEffect(() => {
    if (!activeRestaurant?.id) return;
    let cancelled = false;
    setLoadingReviews(true);
    const reviewsPath = `restaurants/${activeRestaurant.id}/reviews`;
    const unsub = onSnapshot(
      collection(db, reviewsPath),
      (snap) => {
        if (cancelled) return;
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        setReviewsMap((prev) => ({
          ...prev,
          [activeRestaurant.id]: list
        }));
        setLoadingReviews(false);
      },
      (err) => {
        setLoadingReviews(false);
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, reviewsPath);
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeRestaurant?.id]);
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthProviderNeedsSetup(false);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast("Signed in with Google.");
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      showToast(msg);
    } finally {
      setAuthBusy(false);
    }
  };
  const handleEmailLogin = async (email, password) => {
    setAuthError(null);
    setAuthProviderNeedsSetup(false);
    setAuthBusy(true);
    try {
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        setAuthError("Please enter your email and password.");
        return;
      }
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      showToast("Signed in to Cravix.");
    } catch (err) {
      const code = typeof err === "object" && err !== null && "code" in err ? String(err.code || "") : "";
      if (code === "auth/operation-not-allowed") {
        setAuthProviderNeedsSetup(true);
      }
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      showToast(msg);
    } finally {
      setAuthBusy(false);
    }
  };
  const handleRegister = async (payload) => {
    setAuthError(null);
    setAuthProviderNeedsSetup(false);
    setAuthBusy(true);
    registeringRef.current = true;
    try {
      let targetUser = auth.currentUser;
      if (!targetUser) {
        if (payload.authMethod === "email") {
          const cleanEmail = payload.email.trim();
          if (!cleanEmail || !payload.password || payload.password.length < 6) {
            setAuthError("Please provide a valid email and a password of at least 6 characters.");
            return;
          }
          const cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
          targetUser = cred.user;
          await updateProfile(targetUser, {
            displayName: clampString(payload.displayName || "Cravix Member", 100)
          }).catch(() => {
          });
        } else {
          const cred = await signInWithPopup(auth, googleProvider);
          targetUser = cred.user;
        }
      }
      const userRef = doc(db, "users", targetUser.uid);
      const existingSnap = await getDoc(userRef);
      const isDesignatedAdmin = Boolean(targetUser.emailVerified) && targetUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (existingData.accountRole) {
          const adminFlag = isDesignatedAdmin || existingData.accountRole === "admin";
          const finalRole = adminFlag ? "admin" : existingData.accountRole;
          setIsAdmin(adminFlag);
          setUserProfile(existingData);
          setAccountRole(finalRole);
          setNeedsRegistration(false);
          if (existingData.savedCity && existingData.savedLocality) {
            const existingCoords = getLocalityCoords({
              city: existingData.savedCity,
              locality: existingData.savedLocality
            });
            setLocation({
              city: existingData.savedCity,
              locality: existingData.savedLocality,
              lat: existingCoords.lat,
              lng: existingCoords.lng
            });
          }
          setCurrentView(resolveRoleHomeView(finalRole, adminFlag));
          setShowLanding(false);
          showToast(
            `Account already registered as ${finalRole.replace("_", " ")}. Opened your dashboard.`
          );
          return;
        }
      }
      if (isDesignatedAdmin) {
        const batch2 = writeBatch(db);
        const claimRef = doc(db, "system", "adminClaim");
        const claimSnap = await getDoc(claimRef);
        if (!claimSnap.exists()) {
          batch2.set(claimRef, {
            adminUid: targetUser.uid,
            claimedAt: serverTimestamp()
          });
        }
        const adminFields = {
          displayName: clampString(targetUser.displayName || payload.displayName || "Platform Admin", 100),
          photoUrl: clampString(targetUser.photoURL || "", 500),
          savedCity: clampString(payload.city || "Bengaluru", 60),
          savedLocality: clampString(payload.locality || "Indiranagar", 80),
          accountRole: "admin"
        };
        if (existingSnap.exists()) {
          batch2.update(userRef, { ...adminFields, updatedAt: serverTimestamp() });
        } else {
          batch2.set(userRef, {
            uid: targetUser.uid,
            ...adminFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
        await batch2.commit();
        const adminRegCoords = getLocalityCoords({
          city: adminFields.savedCity,
          locality: adminFields.savedLocality
        });
        setUser(targetUser);
        setIsAdmin(true);
        setUserProfile({ uid: targetUser.uid, ...adminFields });
        setAccountRole("admin");
        setNeedsRegistration(false);
        setLocation({
          city: adminFields.savedCity,
          locality: adminFields.savedLocality,
          lat: adminRegCoords.lat,
          lng: adminRegCoords.lng
        });
        setCurrentView("admin");
        setShowLanding(false);
        showToast("Signed in as Platform Admin.");
        return;
      }
      const cleanName = clampString(
        payload.displayName || targetUser.displayName || "Cravix Member",
        100
      );
      const cleanEmail = clampString(targetUser.email || payload.email || "", 150);
      const cleanCity = clampString(payload.city || "Bengaluru", 60);
      const cleanLocality = clampString(payload.locality || "Indiranagar", 80);
      const cleanPhone = clampString(payload.phone || "", 20);
      const cleanBusiness = clampString(payload.partnerBusinessName || "", 100);
      const cleanCuisines = clampString(payload.partnerCuisines || "Indian, Multi-Cuisine", 140);
      const cleanVehicle = clampString(payload.vehicleType || "", 60);
      const cleanClaimedRestId = payload.role === "restaurant" && payload.claimedRestaurantId
        ? clampString(payload.claimedRestaurantId, 128)
        : "";
      const isPartnerRole = payload.role === "restaurant" || payload.role === "delivery_partner";
      const initialApprovalStatus = isPartnerRole ? "pending" : "not_required";
      const batch = writeBatch(db);
      const profileFields = {
        displayName: cleanName,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        photoUrl: clampString(targetUser.photoURL || "", 500),
        savedCity: cleanCity,
        savedLocality: cleanLocality,
        accountRole: payload.role,
        partnerApprovalStatus: initialApprovalStatus,
        ...cleanPhone ? { phone: cleanPhone } : {},
        ...payload.role === "restaurant" && cleanClaimedRestId ? { claimedRestaurantId: cleanClaimedRestId } : {},
        ...payload.role === "restaurant" && cleanBusiness ? { partnerBusinessName: cleanBusiness, partnerCuisines: cleanCuisines } : {},
        ...payload.role === "delivery_partner" && cleanVehicle ? { vehicleType: cleanVehicle } : {}
      };
      if (existingSnap.exists()) {
        batch.update(userRef, {
          ...profileFields,
          updatedAt: serverTimestamp()
        });
      } else {
        batch.set(userRef, {
          uid: targetUser.uid,
          ...profileFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      await batch.commit();
      const nextProfile = {
        uid: targetUser.uid,
        ...profileFields
      };
      const initCoords = getLocalityCoords({ city: cleanCity, locality: cleanLocality });
      setUser(targetUser);
      setIsAdmin(false);
      setUserProfile(nextProfile);
      setAccountRole(payload.role);
      setNeedsRegistration(false);
      setLocation({
        city: cleanCity,
        locality: cleanLocality,
        lat: initCoords.lat,
        lng: initCoords.lng
      });
      setCurrentView(resolveRoleHomeView(payload.role, false));
      setShowLanding(false);
      showToast(
        isPartnerRole
          ? "Partner application submitted! Waiting for Cravix Admin approval."
          : "Registered as customer! Welcome to Cravix."
      );
    } catch (err) {
      const code = typeof err === "object" && err !== null && "code" in err ? String(err.code || "") : "";
      if (code === "auth/operation-not-allowed") {
        setAuthProviderNeedsSetup(true);
      }
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      registeringRef.current = false;
      setAuthBusy(false);
    }
  };
  const handleSignOut = async () => {
    await signOut(auth);
    setShowLanding(true);
    setCurrentView("discover");
    setNeedsRegistration(false);
    setAuthError(null);
    setAuthProviderNeedsSetup(false);
    setAuthSuspendedMessage("");
    navigateToPath("/");
    showToast("Signed out.");
  };
  const handleSelectLocation = async (nextLoc) => {
    const resolvedCoords = getLocalityCoords(nextLoc);
    const enrichedLoc = {
      ...nextLoc,
      lat: nextLoc.lat ?? resolvedCoords.lat,
      lng: nextLoc.lng ?? resolvedCoords.lng
    };
    setLocation(enrichedLoc);
    showToast(`Location updated to ${enrichedLoc.locality}, ${enrichedLoc.city}`);
    if (user && userProfile?.accountRole) {
      try {
        await updateDoc(doc(db, "users", user.uid), {
          savedCity: clampString(enrichedLoc.city, 60),
          savedLocality: clampString(enrichedLoc.locality, 80),
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };
  const handleAddToCart = (restaurantOrPayload, maybeItem) => {
    const isPayload = Boolean(
      restaurantOrPayload &&
      typeof restaurantOrPayload === "object" &&
      "item" in restaurantOrPayload &&
      "restaurant" in restaurantOrPayload
    );
    const restaurant = isPayload ? restaurantOrPayload.restaurant : restaurantOrPayload;
    const item = isPayload ? restaurantOrPayload.item : maybeItem;
    if (!restaurant || !item) return;

    const qtyToAdd = clampNumber(Number(isPayload ? restaurantOrPayload.quantity : 1) || 1, 1, 20);
    const selectedCustomizations = isPayload && Array.isArray(restaurantOrPayload.selectedCustomizations)
      ? restaurantOrPayload.selectedCustomizations
      : [];
    const customizationTotal = Number(isPayload ? restaurantOrPayload.customizationTotal || 0 : 0);
    const customizationSummary = isPayload ? String(restaurantOrPayload.customizationSummary || "") : "";
    const customizationKey = isPayload && restaurantOrPayload.customizationKey
      ? String(restaurantOrPayload.customizationKey)
      : "default";
    const basePrice = Number(item.price || 0);
    const unitPrice = isPayload && restaurantOrPayload.unitPrice !== undefined
      ? Number(restaurantOrPayload.unitPrice)
      : computeCustomizedUnitPrice(basePrice, customizationTotal);
    const cartLineId = buildCartLineId(item.id, customizationKey);
    const newEntry = {
      cartLineId,
      item,
      quantity: qtyToAdd,
      basePrice,
      customizationTotal,
      unitPrice,
      customizationKey,
      customizationSummary,
      selectedCustomizations
    };

    if (cartRestaurant && cartRestaurant.id !== restaurant.id && cart.length > 0) {
      setCart([newEntry]);
      setCartRestaurant(restaurant);
      showToast(`Started new bag from ${restaurant.name}`);
      return;
    }
    setCartRestaurant(restaurant);
    setCart((prev) => {
      const existing = prev.find((c) => (c.cartLineId || buildCartLineId(c.item.id, c.customizationKey)) === cartLineId);
      if (existing) {
        return prev.map(
          (c) => (c.cartLineId || buildCartLineId(c.item.id, c.customizationKey)) === cartLineId
            ? { ...c, quantity: Math.min(20, c.quantity + qtyToAdd) }
            : c
        );
      }
      return [...prev, newEntry];
    });
  };
  const handleUpdateCartQuantity = (lineOrItemId, delta) => {
    setCart((prev) => {
      const updated = prev.map((c) => {
        const matches = c.cartLineId === lineOrItemId
          || (!c.cartLineId && c.item.id === lineOrItemId)
          || (c.cartLineId && lineOrItemId === c.item.id && prev.filter((x) => x.item.id === c.item.id).length === 1);
        return matches ? { ...c, quantity: c.quantity + delta } : c;
      }).filter((c) => c.quantity > 0);
      if (updated.length === 0) {
        setCartRestaurant(null);
      }
      return updated;
    });
  };
  const handleUpdateCartCustomizations = (oldLineId, payload) => {
    if (!payload?.item) return;
    const nextKey = String(payload.customizationKey || "default");
    const nextLineId = buildCartLineId(payload.item.id, nextKey);
    const basePrice = Number(payload.item.price || 0);
    const customizationTotal = Number(payload.customizationTotal || 0);
    const unitPrice = payload.unitPrice !== undefined
      ? Number(payload.unitPrice)
      : computeCustomizedUnitPrice(basePrice, customizationTotal);
    const qty = clampNumber(Number(payload.quantity) || 1, 1, 20);
    const nextEntry = {
      cartLineId: nextLineId,
      item: payload.item,
      quantity: qty,
      basePrice,
      customizationTotal,
      unitPrice,
      customizationKey: nextKey,
      customizationSummary: String(payload.customizationSummary || ""),
      selectedCustomizations: Array.isArray(payload.selectedCustomizations) ? payload.selectedCustomizations : []
    };
    setCart((prev) => {
      const withoutOld = prev.filter((c) => (c.cartLineId || c.item.id) !== oldLineId);
      const existingTarget = withoutOld.find((c) => (c.cartLineId || buildCartLineId(c.item.id, c.customizationKey)) === nextLineId);
      if (existingTarget) {
        return withoutOld.map((c) =>
          (c.cartLineId || buildCartLineId(c.item.id, c.customizationKey)) === nextLineId
            ? { ...c, quantity: Math.min(20, c.quantity + qty) }
            : c
        );
      }
      const oldIndex = prev.findIndex((c) => (c.cartLineId || c.item.id) === oldLineId);
      if (oldIndex < 0) return [...withoutOld, nextEntry];
      const copy = [...withoutOld];
      copy.splice(Math.min(oldIndex, copy.length), 0, nextEntry);
      return copy;
    });
    showToast(`Updated customizations for ${payload.item.name}.`);
  };
  const handleClearCart = () => {
    setCart([]);
    setCartRestaurant(null);
  };
  const handleReorder = useCallback(
    async (order) => {
      if (!order.items || order.items.length === 0) {
        showToast("No items found in this order.");
        return;
      }
      const existingRestaurant = restaurants.find((r) => r.id === order.restaurantId);
      const targetRestaurant = existingRestaurant || {
        id: order.restaurantId,
        name: order.restaurantName,
        city: order.deliveryCity || location.city,
        locality: order.restaurantLocality,
        cuisines: "Re-ordered Kitchen",
        rating: 4.5,
        ratingCount: 100,
        deliveryTimeMins: 30,
        costForTwo: 500,
        distanceKm: 2.5,
        offerText: "",
        imageUrl: FOOD_IMAGES.thali,
        featuredDish: order.items[0]?.name || "Chef Special",
        isPureVeg: order.items.every((i) => i.isVeg),
        isOpen: true
      };
      if (!targetRestaurant.isOpen) {
        showToast(`${targetRestaurant.name} is currently closed for orders.`);
        return;
      }
      let currentMenuItems = menuMap[order.restaurantId] || getSeedMenuForRestaurant(order.restaurantId, order.restaurantLocality);
      if (isFirestoreSeeded) {
        const path = `restaurants/${order.restaurantId}/menuItems`;
        try {
          const snap = await getDocs(collection(db, path));
          if (!snap.empty) {
            currentMenuItems = snap.docs.map((d) => ({
              id: d.id,
              ...d.data()
            }));
            setMenuMap((prev) => ({ ...prev, [order.restaurantId]: currentMenuItems }));
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      }
      const rebuiltCart = [];
      let skippedUnavailable = 0;
      for (const line of order.items) {
        const matched = currentMenuItems.find((m) => m.id === line.itemId) || currentMenuItems.find(
          (m) => m.name.trim().toLowerCase() === line.name.trim().toLowerCase()
        );
        const selectedCustomizations = Array.isArray(line.selectedCustomizations) ? line.selectedCustomizations : [];
        const customizationKey = String(line.customizationKey || "default");
        const customizationSummary = String(line.customizationSummary || "");
        const customizationTotal = Number(line.customizationTotal || 0);
        if (matched) {
          if (!matched.isAvailable) {
            skippedUnavailable += 1;
            continue;
          }
          const basePrice = Number(matched.price || 0);
          rebuiltCart.push({
            cartLineId: buildCartLineId(matched.id, customizationKey),
            item: matched,
            quantity: clampNumber(line.quantity, 1, 20),
            basePrice,
            customizationTotal,
            unitPrice: computeCustomizedUnitPrice(basePrice, customizationTotal),
            customizationKey,
            customizationSummary,
            selectedCustomizations
          });
        } else {
          const fallbackBase = Number(line.basePrice ?? line.price ?? 0);
          rebuiltCart.push({
            cartLineId: buildCartLineId(line.itemId, customizationKey),
            item: {
              id: line.itemId,
              restaurantId: order.restaurantId,
              name: line.name,
              category: "Re-ordered",
              description: "",
              price: fallbackBase,
              isVeg: Boolean(line.isVeg),
              isBestseller: false,
              isAvailable: true,
              rating: targetRestaurant.rating || 4.5,
              imageUrl: targetRestaurant.imageUrl || FOOD_IMAGES.thali
            },
            quantity: clampNumber(line.quantity, 1, 20),
            basePrice: fallbackBase,
            customizationTotal,
            unitPrice: computeCustomizedUnitPrice(fallbackBase, customizationTotal),
            customizationKey,
            customizationSummary,
            selectedCustomizations
          });
        }
      }
      if (rebuiltCart.length === 0) {
        showToast(`All items from ${targetRestaurant.name} are currently unavailable.`);
        return;
      }
      const totalQty = rebuiltCart.reduce((sum, c) => sum + c.quantity, 0);
      setCartRestaurant(targetRestaurant);
      setCart(rebuiltCart);
      setActiveRestaurant(null);
      setCartOpen(true);
      if (skippedUnavailable > 0) {
        showToast(
          `Added ${totalQty} item(s) from ${targetRestaurant.name}. ${skippedUnavailable} unavailable dish(es) skipped.`
        );
      } else {
        showToast(`Loaded ${totalQty} item(s) from ${targetRestaurant.name} into your bag.`);
      }
    },
    [restaurants, location.city, menuMap, isFirestoreSeeded, showToast]
  );
  // MongoDB is now the primary database via /api/db/*; no secondary mirror HTTP writes needed.
  const syncEventToMongo = useCallback(async () => {}, []);
  const mirrorDispatchLogToMongo = useCallback(async () => {}, []);
  const myPartnerPresence = useMemo(
    () => (user?.uid ? deliveryPartners.find((p) => p.uid === user.uid) || null : null),
    [deliveryPartners, user?.uid]
  );
  useEffect(() => {
    const canViewFleet = Boolean(
      authReady &&
      user &&
      !needsRegistration &&
      (isAdmin || accountRole === "admin" || (isApprovedPartner && (accountRole === "restaurant" || accountRole === "delivery_partner")))
    );
    if (!canViewFleet) {
      setDeliveryPartners([]);
      return undefined;
    }
    let cancelled = false;
    const unsub = onSnapshot(
      collection(db, "deliveryPartners"),
      (snap) => {
        if (cancelled) return;
        setDeliveryPartners(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        if (cancelled || isAbortError(err)) return;
        logFirestoreListenerError(err, OperationType.LIST, "deliveryPartners");
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, needsRegistration, isAdmin, accountRole, isApprovedPartner]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration || accountRole !== "delivery_partner" || !isApprovedPartner || !userProfile) {
      return;
    }
    let cancelled = false;
    const partnerRef = doc(db, "deliveryPartners", user.uid);
    getDoc(partnerRef).then(async (snap) => {
      if (cancelled || snap.exists()) return;
      const city = clampString(userProfile.savedCity || location.city || "Bengaluru", 60);
      const locality = clampString(userProfile.savedLocality || location.locality || "Indiranagar", 80);
      const baseCoords = getLocalityCoords({ city, locality });
      const payload = {
        uid: user.uid,
        displayName: clampString(userProfile.displayName || user.displayName || "Delivery Partner", 100),
        phone: clampString(userProfile.phone || "", 20),
        vehicleType: clampString(userProfile.vehicleType || "Two-Wheeler", 60),
        city,
        locality,
        lat: baseCoords.lat,
        lng: baseCoords.lng,
        isOnline: true,
        isAvailable: true,
        activeOrderId: "",
        locationUpdatedAt: new Date().toISOString()
      };
      await setDoc(partnerRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      void syncEventToMongo("deliveryPartner", payload);
    }).catch((err) => {
      if (!cancelled && !isAbortError(err)) {
        logFirestoreListenerError(err, OperationType.CREATE, `deliveryPartners/${user.uid}`);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, needsRegistration, accountRole, isApprovedPartner, userProfile, location.city, location.locality, syncEventToMongo]);
  useEffect(() => {
    if (!authReady || !user || needsRegistration || accountRole !== "delivery_partner" || !isApprovedPartner || !myPartnerPresence) {
      return undefined;
    }
    if (!myPartnerPresence.isOnline) {
      setGpsStatus("Offline — go Online to share live GPS.");
      return undefined;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Browser GPS unavailable — using saved city hub coordinates.");
      return undefined;
    }
    let cancelled = false;
    setGpsStatus("Live GPS tracking active");
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const prev = lastGpsPushRef.current;
        const now = Date.now();
        const movedEnough = prev.lat === null || Math.abs(nextLat - prev.lat) > 0.00045 || Math.abs(nextLng - prev.lng) > 0.00045;
        if (!movedEnough && now - prev.ts < 12000) return;
        lastGpsPushRef.current = { ts: now, lat: nextLat, lng: nextLng };
        const iso = new Date().toISOString();
        setGpsStatus(`Live GPS (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
        updateDoc(doc(db, "deliveryPartners", user.uid), {
          lat: nextLat,
          lng: nextLng,
          locationUpdatedAt: iso,
          updatedAt: serverTimestamp()
        }).then(() => {
          void syncEventToMongo("deliveryPartner", {
            ...myPartnerPresence,
            lat: nextLat,
            lng: nextLng,
            locationUpdatedAt: iso
          });
        }).catch(() => {
        });
      },
      () => {
        if (!cancelled) {
          setGpsStatus("Using saved city hub GPS (enable browser location for exact ping).");
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 }
    );
    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [authReady, user, needsRegistration, accountRole, isApprovedPartner, myPartnerPresence, syncEventToMongo]);
  useEffect(() => {
    if (!authReady || !user || !isAdmin || partnerUsers.length === 0) return;
    const existingIds = new Set(deliveryPartners.map((p) => p.uid || p.id));
    const missingApprovedRiders = partnerUsers.filter(
      (u) =>
        u.accountRole === "delivery_partner" &&
        u.partnerApprovalStatus === "approved" &&
        u.uid &&
        !existingIds.has(u.uid) &&
        !syncedApprovedRidersRef.current.has(u.uid)
    );
    if (missingApprovedRiders.length === 0) return;
    for (const rider of missingApprovedRiders) {
      syncedApprovedRidersRef.current.add(rider.uid);
      const cleanCity = clampString(rider.savedCity || "Bengaluru", 60) || "Bengaluru";
      const cleanLocality = clampString(rider.savedLocality || "Indiranagar", 80) || "Indiranagar";
      const coords = getLocalityCoords({ city: cleanCity, locality: cleanLocality });
      setDoc(doc(db, "deliveryPartners", rider.uid), {
        uid: rider.uid,
        displayName: clampString(rider.displayName || "Delivery Partner", 100) || "Delivery Partner",
        ...(rider.phone ? { phone: clampString(rider.phone, 20) } : {}),
        vehicleType: clampString(rider.vehicleType || "Two-Wheeler", 60) || "Two-Wheeler",
        city: cleanCity,
        locality: cleanLocality,
        lat: coords.lat,
        lng: coords.lng,
        isOnline: true,
        isAvailable: true,
        activeOrderId: "",
        locationUpdatedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }).catch(() => {
        syncedApprovedRidersRef.current.delete(rider.uid);
      });
    }
  }, [authReady, user, isAdmin, partnerUsers, deliveryPartners]);
  useEffect(() => {
    if (!user || accountRole !== "delivery_partner" || !isApprovedPartner || !myPartnerPresence?.activeOrderId) {
      return undefined;
    }
    const trackedOrderId = String(myPartnerPresence.activeOrderId || "").trim();
    if (!trackedOrderId) return undefined;
    const releaseStalePresence = () => {
      updateDoc(doc(db, "deliveryPartners", user.uid), {
        activeOrderId: "",
        isAvailable: myPartnerPresence.isOnline === true,
        updatedAt: serverTimestamp()
      }).catch(() => {
      });
    };
    const activeOrd = orders.find((o) => o.id === trackedOrderId);
    if (activeOrd) {
      if (
        activeOrd.status === "delivered" ||
        activeOrd.status === "cancelled" ||
        (activeOrd.riderUid && activeOrd.riderUid !== user.uid)
      ) {
        releaseStalePresence();
      }
      return undefined;
    }
    if (ordersLoading) return undefined;
    let cancelled = false;
    getDoc(doc(db, "orders", trackedOrderId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          releaseStalePresence();
          return;
        }
        const data = snap.data();
        if (
          data.status === "delivered" ||
          data.status === "cancelled" ||
          (data.riderUid && data.riderUid !== user.uid)
        ) {
          releaseStalePresence();
        }
      })
      .catch(() => {
      });
    return () => {
      cancelled = true;
    };
  }, [user, accountRole, isApprovedPartner, myPartnerPresence, orders, ordersLoading]);
  const distributeOrderPayment = useCallback(
    async (orderInput, { markDelivered = false, orderExtraFields = null } = {}) => {
      if (!user || !orderInput?.id) return null;
      const orderId = orderInput.id;
      const distRef = doc(db, "paymentDistributions", orderId);
      const existingDistSnap = await getDoc(distRef);
      if (existingDistSnap.exists()) {
        return existingDistSnap.data();
      }
      const idToken = await user.getIdToken();
      const res = await fetch("/api/payments/distribute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          orderId,
          customerUid: orderInput.userId,
          restaurantId: orderInput.restaurantId,
          restaurantOwnerId: orderInput.restaurantOwnerId || "platform_catalog",
          restaurantName: orderInput.restaurantName,
          riderUid: orderInput.riderUid || "",
          riderName: orderInput.riderName || "Assigned Rider",
          subtotal: orderInput.subtotal,
          discount: orderInput.discount || 0,
          deliveryFee: orderInput.deliveryFee || 0,
          taxes: orderInput.taxes || 0,
          totalAmount: orderInput.totalAmount,
          paymentMethod: orderInput.paymentMethod,
          paymentId: orderInput.paymentId || "",
          markDelivered
        })
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409 && data?.alreadyDistributed) {
        const recheckSnap = await getDoc(distRef);
        if (recheckSnap.exists()) {
          return recheckSnap.data();
        }
        if (!data?.distribution || !Array.isArray(data?.transactions)) {
          return data?.distribution || null;
        }
      } else if (!res.ok) {
        throw new Error(data?.error || "Failed to calculate backend payment distribution.");
      }
      const { distribution, transactions } = data || {};
      if (!distribution || !Array.isArray(transactions)) {
        throw new Error("Invalid payment split payload returned from server.");
      }
      const batch = writeBatch(db);
      batch.set(distRef, {
        ...distribution,
        ...(distribution.restaurantSettlementStatus === "settled" ? { restaurantSettledAt: serverTimestamp() } : {}),
        ...(distribution.deliverySettlementStatus === "settled" ? { deliverySettledAt: serverTimestamp() } : {}),
        ...(distribution.adminSettlementStatus === "settled" ? { adminSettledAt: serverTimestamp() } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      for (const tx of transactions) {
        const { id: txId, ...txFields } = tx;
        batch.set(doc(db, "paymentTransactions", txId), {
          ...txFields,
          ...(txFields.settlementStatus === "settled" ? { settledAt: serverTimestamp() } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      const orderRef = doc(db, "orders", orderId);
      const orderSnap = await getDoc(orderRef);
      const orderPatch = {
        distributionId: orderId,
        distributionStatus: "distributed",
        ...(orderExtraFields || {}),
        updatedAt: serverTimestamp()
      };
      if (isAdmin && orderSnap.exists() && !isExistingOrderSchemaValid(orderSnap.data())) {
        batch.set(orderRef, buildSanitizedOrderPayload(orderSnap.data(), orderPatch, serverTimestamp()));
      } else {
        batch.update(orderRef, orderPatch);
      }
      await batch.commit();
      return distribution;
    },
    [user, isAdmin]
  );
  const voidOrderDistributionIfPending = useCallback(async (orderId, orderUpdateFields) => {
    const orderRef = doc(db, "orders", orderId);
    const distRef = doc(db, "paymentDistributions", orderId);
    const [orderSnap, distSnap] = await Promise.all([getDoc(orderRef), getDoc(distRef)]);
    const batch = writeBatch(db);
    let orderPatch = {
      ...orderUpdateFields,
      updatedAt: serverTimestamp()
    };
    if (distSnap.exists()) {
      const distData = distSnap.data();
      const canVoidDist = distData.restaurantSettlementStatus === "pending" && distData.deliverySettlementStatus === "pending";
      orderPatch = {
        ...orderUpdateFields,
        distributionStatus: canVoidDist ? "voided" : distData.restaurantSettlementStatus === "voided" ? "voided" : "distributed",
        updatedAt: serverTimestamp()
      };
      if (canVoidDist) {
        batch.update(distRef, {
          restaurantSettlementStatus: "voided",
          deliverySettlementStatus: "voided",
          adminSettlementStatus: "voided",
          updatedAt: serverTimestamp()
        });
        for (const suffix of ["restaurant", "delivery", "admin"]) {
          const txRef = doc(db, "paymentTransactions", `${orderId}_${suffix}`);
          const txSnap = await getDoc(txRef);
          if (
            txSnap.exists() &&
            (txSnap.data().settlementStatus === "pending" ||
              (isAdmin && suffix === "admin" && txSnap.data().settlementStatus !== "voided"))
          ) {
            batch.update(txRef, {
              settlementStatus: "voided",
              updatedAt: serverTimestamp()
            });
          }
        }
      }
    }
    if (isAdmin && orderSnap.exists() && !isExistingOrderSchemaValid(orderSnap.data())) {
      batch.set(orderRef, buildSanitizedOrderPayload(orderSnap.data(), orderPatch, serverTimestamp()));
    } else {
      batch.update(orderRef, orderPatch);
    }
    await batch.commit();
  }, [isAdmin]);
  const handleSaveCommissionConfig = useCallback(
    async (nextConfig) => {
      if (!user || !isAdmin) {
        throw new Error("Only Cravix Admin can modify platform commission rules.");
      }
      const idToken = await user.getIdToken();
      const res = await fetch("/api/payments/commission-config", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify(nextConfig)
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save commission configuration.");
      }
      const normalized = normalizeCommissionConfig(data.config || nextConfig);
      await setDoc(doc(db, "system", "commissionConfig"), {
        ...normalized,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp()
      });
      setCommissionConfig(normalized);
      showToast("Commission split rules saved.");
    },
    [user, isAdmin, showToast]
  );
  const handleUpdateTransactionSettlement = useCallback(
    async (tx, targetStatus) => {
      if (!user || !isAdmin) {
        throw new Error("Only Cravix Admin can settle payouts.");
      }
      if (!tx?.id || !tx?.orderId) return;
      const idToken = await user.getIdToken();
      const res = await fetch("/api/payments/settle", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          transactionId: tx.id,
          targetStatus
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to authorize payout settlement.");
      }
      const batch = writeBatch(db);
      const txRef = doc(db, "paymentTransactions", tx.id);
      batch.update(txRef, {
        settlementStatus: data.targetStatus,
        settlementRef: data.settlementRef,
        settledByUid: user.uid,
        ...(data.targetStatus === "settled" ? { settledAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp()
      });
      const distRef = doc(db, "paymentDistributions", tx.orderId);
      const distSnap = await getDoc(distRef);
      if (distSnap.exists()) {
        if (tx.recipientType === "restaurant") {
          batch.update(distRef, {
            restaurantSettlementStatus: data.targetStatus,
            restaurantSettlementRef: data.settlementRef,
            ...(data.targetStatus === "settled" ? { restaurantSettledAt: serverTimestamp() } : {}),
            updatedAt: serverTimestamp()
          });
        } else if (tx.recipientType === "delivery_partner") {
          batch.update(distRef, {
            deliverySettlementStatus: data.targetStatus,
            deliverySettlementRef: data.settlementRef,
            ...(data.targetStatus === "settled" ? { deliverySettledAt: serverTimestamp() } : {}),
            updatedAt: serverTimestamp()
          });
        }
      }
      await batch.commit();
      void syncEventToMongo("transaction", {
        ...tx,
        transactionId: tx.id,
        settlementStatus: data.targetStatus,
        settlementRef: data.settlementRef,
        settledByUid: user.uid
      });
      showToast(
        data.targetStatus === "settled"
          ? `Payout settled (${data.settlementRef}).`
          : `Payout marked processing (${data.settlementRef}).`
      );
    },
    [user, isAdmin, showToast, syncEventToMongo]
  );
  const handleBatchSettleTransactions = useCallback(
    async (txList) => {
      if (!user || !isAdmin) {
        throw new Error("Only Cravix Admin can batch-settle payouts.");
      }
      if (!Array.isArray(txList) || txList.length === 0) return 0;
      const idToken = await user.getIdToken();
      const CHUNK_SIZE = 40;
      let totalSettled = 0;

      for (let i = 0; i < txList.length; i += CHUNK_SIZE) {
        const chunk = txList.slice(i, i + CHUNK_SIZE);
        const res = await fetch("/api/payments/settle-batch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            items: chunk.map((t) => ({ transactionId: t.id }))
          })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          if (res.status === 409 && totalSettled > 0) {
            continue;
          }
          throw new Error(data?.error || "Batch settlement failed.");
        }
        const settlements = Array.isArray(data?.settlements) ? data.settlements : [];
        if (settlements.length === 0) continue;

        const txById = new Map(chunk.map((t) => [t.id, t]));
        const distUpdatesByOrder = new Map();
        const batch = writeBatch(db);
        for (const s of settlements) {
          const tx = txById.get(s.transactionId);
          if (!tx) continue;
          batch.update(doc(db, "paymentTransactions", s.transactionId), {
            settlementStatus: "settled",
            settlementRef: s.settlementRef,
            settledByUid: user.uid,
            settledAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          const distPatch = distUpdatesByOrder.get(tx.orderId) || { updatedAt: serverTimestamp() };
          if (tx.recipientType === "restaurant") {
            distPatch.restaurantSettlementStatus = "settled";
            distPatch.restaurantSettlementRef = s.settlementRef;
            distPatch.restaurantSettledAt = serverTimestamp();
          } else if (tx.recipientType === "delivery_partner") {
            distPatch.deliverySettlementStatus = "settled";
            distPatch.deliverySettlementRef = s.settlementRef;
            distPatch.deliverySettledAt = serverTimestamp();
          }
          distUpdatesByOrder.set(tx.orderId, distPatch);
        }
        const distEntries = Array.from(distUpdatesByOrder.entries());
        const distSnaps = await Promise.all(
          distEntries.map(([orderId]) => getDoc(doc(db, "paymentDistributions", orderId)))
        );
        distEntries.forEach(([orderId, patch], idx) => {
          if (distSnaps[idx]?.exists()) {
            batch.update(doc(db, "paymentDistributions", orderId), patch);
          }
        });
        await batch.commit();
        totalSettled += settlements.length;
        for (const s of settlements) {
          const tx = txById.get(s.transactionId);
          if (!tx) continue;
          void syncEventToMongo("transaction", {
            ...tx,
            transactionId: s.transactionId,
            settlementStatus: "settled",
            settlementRef: s.settlementRef,
            settledByUid: user.uid
          });
        }
      }
      showToast(`Settled ${totalSettled} pending payout(s).`);
      return totalSettled;
    },
    [user, isAdmin, showToast, syncEventToMongo]
  );
  const handleDistributeEligibleOrder = useCallback(
    async (order) => {
      const dist = await distributeOrderPayment(order);
      if (dist) {
        showToast(`Distributed order #${order.id.slice(-6).toUpperCase()} split.`);
      }
      return dist;
    },
    [distributeOrderPayment, showToast]
  );
  const handleAdminReviewPartner = useCallback(
    async (partnerUser, decision, note = "", targetRestaurantId = "") => {
      if (!user || !isAdmin) {
        throw new Error("Only Cravix Admin can approve or reject partner applications.");
      }
      if (!partnerUser?.uid || (decision !== "approved" && decision !== "rejected")) {
        throw new Error("Invalid partner approval decision.");
      }
      const cleanNote = clampString(note || "", 300);
      const userPath = `users/${partnerUser.uid}`;
      try {
        await updateDoc(doc(db, "users", partnerUser.uid), {
          partnerApprovalStatus: decision,
          partnerApprovalNote: cleanNote,
          partnerReviewedByUid: user.uid,
          partnerReviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
      if (partnerUser.accountRole === "restaurant") {
        const ownedKitchens = restaurants.filter((r) => r.ownerId === partnerUser.uid);
        const requestedClaimId = clampString(
          targetRestaurantId || partnerUser.claimedRestaurantId || "",
          128
        );
        if (decision === "approved") {
          if (requestedClaimId) {
            const targetRest = restaurants.find((r) => r.id === requestedClaimId);
            const restRef = doc(db, "restaurants", requestedClaimId);
            try {
              const snap = await getDoc(restRef);
              if (snap.exists()) {
                await updateDoc(restRef, {
                  ownerId: partnerUser.uid,
                  isOpen: true,
                  updatedAt: serverTimestamp()
                });
              } else {
                const seedRest = SEED_CATALOG.find((b) => b.restaurant.id === requestedClaimId)?.restaurant || targetRest;
                if (seedRest) {
                  const { id: _rId, ...restFields } = seedRest;
                  await setDoc(restRef, {
                    ...restFields,
                    ownerId: partnerUser.uid,
                    isOpen: true,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                  });
                }
              }
              void syncEventToMongo("restaurant", {
                ...(targetRest || {}),
                id: requestedClaimId,
                restaurantId: requestedClaimId,
                ownerId: partnerUser.uid,
                isOpen: true
              });
              const ordSnap = await getDocs(
                query(collection(db, "orders"), where("restaurantId", "==", requestedClaimId))
              );
              for (const oDoc of ordSnap.docs) {
                const oData = oDoc.data();
                if (!isOrderTerminal(oData.status) && oData.restaurantOwnerId !== partnerUser.uid) {
                  if (isExistingOrderSchemaValid(oData)) {
                    await updateDoc(oDoc.ref, {
                      restaurantOwnerId: partnerUser.uid,
                      updatedAt: serverTimestamp()
                    });
                  } else {
                    await setDoc(
                      oDoc.ref,
                      buildSanitizedOrderPayload(oData, { restaurantOwnerId: partnerUser.uid }, serverTimestamp())
                    );
                  }
                }
              }
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `restaurants/${requestedClaimId}`);
            }
          } else if (ownedKitchens.length === 0 && partnerUser.partnerBusinessName) {
            const cleanBusiness = clampString(partnerUser.partnerBusinessName, 100);
            const cleanCity = clampString(partnerUser.savedCity || "Bengaluru", 60);
            const cleanLocality = clampString(partnerUser.savedLocality || "Indiranagar", 80);
            const restId = `rest_${sanitizeId(cleanBusiness)}_${Date.now().toString(36)}`;
            const partnerRestCoords = getRestaurantCoords({
              id: restId,
              city: cleanCity,
              locality: cleanLocality
            });
            const restPayload = {
              ownerId: partnerUser.uid,
              name: cleanBusiness,
              city: cleanCity,
              locality: cleanLocality,
              cuisines: clampString(partnerUser.partnerCuisines || "Indian, Multi-Cuisine", 140),
              rating: 4.5,
              ratingCount: 1,
              deliveryTimeMins: 24,
              costForTwo: 260,
              distanceKm: 1.4,
              lat: partnerRestCoords.lat,
              lng: partnerRestCoords.lng,
              offerText: "20% OFF on Opening Orders",
              imageUrl: FOOD_IMAGES.thali,
              featuredDish: "Chef Signature Thali",
              isPureVeg: false,
              isOpen: true
            };
            try {
              await setDoc(doc(db, "restaurants", restId), {
                ...restPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              });
              void syncEventToMongo("restaurant", {
                ...restPayload,
                id: restId,
                restaurantId: restId
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `restaurants/${restId}`);
            }
          } else {
            for (const kitchen of ownedKitchens) {
              if (!kitchen.isOpen) {
                try {
                  await updateDoc(doc(db, "restaurants", kitchen.id), {
                    isOpen: true,
                    updatedAt: serverTimestamp()
                  });
                } catch (err) {
                  handleFirestoreError(err, OperationType.UPDATE, `restaurants/${kitchen.id}`);
                }
              }
            }
          }
        } else if (decision === "rejected") {
          for (const kitchen of ownedKitchens) {
            if (kitchen.isOpen) {
              try {
                await updateDoc(doc(db, "restaurants", kitchen.id), {
                  isOpen: false,
                  updatedAt: serverTimestamp()
                });
              } catch (err) {
                handleFirestoreError(err, OperationType.UPDATE, `restaurants/${kitchen.id}`);
              }
            }
          }
        }
      } else if (partnerUser.accountRole === "delivery_partner") {
        const partnerPresenceRef = doc(db, "deliveryPartners", partnerUser.uid);
        try {
          const presenceSnap = await getDoc(partnerPresenceRef);
          const cleanCity = clampString(partnerUser.savedCity || "Bengaluru", 60) || "Bengaluru";
          const cleanLocality = clampString(partnerUser.savedLocality || "Indiranagar", 80) || "Indiranagar";
          const partnerCoords = getLocalityCoords({ city: cleanCity, locality: cleanLocality });
          if (decision === "approved") {
            if (!presenceSnap.exists()) {
              const newPresence = {
                uid: partnerUser.uid,
                displayName: clampString(partnerUser.displayName || "Delivery Partner", 100) || "Delivery Partner",
                ...(partnerUser.phone ? { phone: clampString(partnerUser.phone, 20) } : {}),
                vehicleType: clampString(partnerUser.vehicleType || "Two-Wheeler", 60) || "Two-Wheeler",
                city: cleanCity,
                locality: cleanLocality,
                lat: partnerCoords.lat,
                lng: partnerCoords.lng,
                isOnline: true,
                isAvailable: true,
                activeOrderId: "",
                locationUpdatedAt: new Date().toISOString()
              };
              await setDoc(partnerPresenceRef, {
                ...newPresence,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              });
              void syncEventToMongo("deliveryPartner", newPresence);
            } else {
              const pExisting = presenceSnap.data();
              if (!pExisting.activeOrderId && (pExisting.isOnline !== true || pExisting.isAvailable !== true)) {
                await updateDoc(partnerPresenceRef, {
                  isOnline: true,
                  isAvailable: true,
                  updatedAt: serverTimestamp()
                });
              }
            }
          } else if (decision === "rejected" && presenceSnap.exists() && !presenceSnap.data().activeOrderId) {
            await updateDoc(partnerPresenceRef, {
              isOnline: false,
              isAvailable: false,
              updatedAt: serverTimestamp()
            });
          }
        } catch (err) {
          console.warn("Delivery partner presence sync error during approval:", err);
        }
      }
      const partnerLabel =
        partnerUser.accountRole === "restaurant"
          ? partnerUser.partnerBusinessName || partnerUser.displayName || "Restaurant Partner"
          : partnerUser.displayName || "Delivery Partner";
      void createAppNotification({
        recipientUid: partnerUser.uid,
        recipientRole: partnerUser.accountRole === "restaurant" ? "restaurant" : "delivery_partner",
        type: "partner_approval",
        title: decision === "approved" ? "Partner Account Approved" : "Partner Application Update",
        message: decision === "approved"
          ? `${partnerLabel} has been approved by Cravix Admin and activated.`
          : `Application update for ${partnerLabel}: ${cleanNote || "Please review and resubmit details."}`,
        actorUid: user.uid
      });
      showToast(
        decision === "approved"
          ? `Approved ${partnerLabel} as ${partnerUser.accountRole === "restaurant" ? "Restaurant Partner" : "Delivery Partner"}.`
          : `Rejected ${partnerLabel}'s partner application.`
      );
    },
    [user, isAdmin, restaurants, showToast, syncEventToMongo]
  );
  const handleUpdatePartnerProfile = useCallback(
    async (targetUid, updates = {}) => {
      if (!user?.uid || !targetUid) {
        throw new Error("Authentication required to update partner profile.");
      }
      if (!isAdmin && user.uid !== targetUid) {
        throw new Error("You can only update your own partner profile.");
      }
      const allowedFields = {};
      if (typeof updates.displayName === "string" && updates.displayName.trim()) {
        allowedFields.displayName = clampString(updates.displayName, 100);
      }
      if (typeof updates.phone === "string") {
        allowedFields.phone = clampString(updates.phone, 20);
      }
      if (typeof updates.vehicleType === "string") {
        allowedFields.vehicleType = clampString(updates.vehicleType, 60);
      }
      if (typeof updates.savedCity === "string" && updates.savedCity.trim()) {
        allowedFields.savedCity = clampString(updates.savedCity, 60);
      }
      if (typeof updates.savedLocality === "string" && updates.savedLocality.trim()) {
        allowedFields.savedLocality = clampString(updates.savedLocality, 80);
      }
      if (typeof updates.licenseNumber === "string") {
        allowedFields.licenseNumber = clampString(updates.licenseNumber, 60);
      }
      if (typeof updates.bankDetails === "string") {
        allowedFields.bankDetails = clampString(updates.bankDetails, 120);
      }
      if (typeof updates.verificationDocStatus === "string" && ["unverified", "pending", "verified"].includes(updates.verificationDocStatus)) {
        if (updates.verificationDocStatus !== "verified" || isAdmin) {
          allowedFields.verificationDocStatus = updates.verificationDocStatus;
        }
      }
      await updateDoc(doc(db, "users", targetUid), {
        ...allowedFields,
        updatedAt: serverTimestamp()
      });
      const resolvedZoneCity = allowedFields.savedCity || userProfile?.savedCity || location.city || "Bengaluru";
      const resolvedZoneLocality = allowedFields.savedLocality || userProfile?.savedLocality || location.locality || "Indiranagar";
      const zoneChanged = Boolean(allowedFields.savedCity || allowedFields.savedLocality);
      const zoneCoords = getLocalityCoords({ city: resolvedZoneCity, locality: resolvedZoneLocality });
      if (zoneChanged && targetUid === user.uid) {
        setLocation({
          city: resolvedZoneCity,
          locality: resolvedZoneLocality,
          lat: zoneCoords.lat,
          lng: zoneCoords.lng
        });
      }
      const partnerPresenceRef = doc(db, "deliveryPartners", targetUid);
      const presenceSnap = await getDoc(partnerPresenceRef).catch(() => null);
      if (presenceSnap && presenceSnap.exists()) {
        const presencePatch = {};
        if (allowedFields.displayName) presencePatch.displayName = allowedFields.displayName;
        if (typeof allowedFields.phone === "string") presencePatch.phone = allowedFields.phone;
        if (allowedFields.vehicleType) presencePatch.vehicleType = allowedFields.vehicleType;
        if (allowedFields.savedCity) presencePatch.city = allowedFields.savedCity;
        if (allowedFields.savedLocality) presencePatch.locality = allowedFields.savedLocality;
        if (zoneChanged) {
          presencePatch.lat = zoneCoords.lat;
          presencePatch.lng = zoneCoords.lng;
          presencePatch.locationUpdatedAt = new Date().toISOString();
        }
        if (Object.keys(presencePatch).length > 0) {
          await updateDoc(partnerPresenceRef, {
            ...presencePatch,
            updatedAt: serverTimestamp()
          });
          void syncEventToMongo("deliveryPartner", {
            uid: targetUid,
            ...presenceSnap.data(),
            ...presencePatch
          });
        }
      }
      showToast("Partner profile saved.");
    },
    [user?.uid, isAdmin, userProfile?.savedCity, userProfile?.savedLocality, location.city, location.locality, showToast, syncEventToMongo]
  );
  const handleAssignRestaurantOwner = useCallback(
    async (restaurantId, nextOwnerUid) => {
      if (!user || !isAdmin || !restaurantId) return;
      const restRef = doc(db, "restaurants", restaurantId);
      const cleanOwnerUid = nextOwnerUid ? clampString(nextOwnerUid, 128) : "";
      try {
        const snap = await getDoc(restRef);
        const existingObj = restaurants.find((r) => r.id === restaurantId);
        if (snap.exists()) {
          const curData = snap.data();
          if (isExistingRestaurantSchemaValid(curData)) {
            await updateDoc(restRef, {
              ownerId: cleanOwnerUid || deleteField(),
              updatedAt: serverTimestamp()
            });
          } else {
            const sanitized = buildSanitizedRestaurantPayload(
              { ...(existingObj || {}), ...curData },
              {
                ownerId: cleanOwnerUid || "platform_catalog",
                createdAt: isFirestoreTimestampLike(curData.createdAt) ? curData.createdAt : serverTimestamp(),
                updatedAt: serverTimestamp()
              }
            );
            await setDoc(restRef, sanitized);
          }
        } else {
          const seedRest = SEED_CATALOG.find((b) => b.restaurant.id === restaurantId)?.restaurant || existingObj;
          if (!seedRest) {
            throw new Error("Restaurant record could not be located.");
          }
          const { id: _rId, ownerId: _oldOwner, ...restFields } = seedRest;
          await setDoc(restRef, {
            ...restFields,
            ...(cleanOwnerUid ? { ownerId: cleanOwnerUid } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
        const nextOrderOwnerId = cleanOwnerUid || "platform_catalog";
        const ordSnap = await getDocs(
          query(collection(db, "orders"), where("restaurantId", "==", restaurantId))
        );
        for (const oDoc of ordSnap.docs) {
          const oData = oDoc.data();
          if (!isOrderTerminal(oData.status) && oData.restaurantOwnerId !== nextOrderOwnerId) {
            if (isExistingOrderSchemaValid(oData)) {
              await updateDoc(oDoc.ref, {
                restaurantOwnerId: nextOrderOwnerId,
                updatedAt: serverTimestamp()
              });
            } else {
              await setDoc(
                oDoc.ref,
                buildSanitizedOrderPayload(oData, { restaurantOwnerId: nextOrderOwnerId }, serverTimestamp())
              );
            }
          }
        }
        void syncEventToMongo("restaurant", {
          ...(existingObj || {}),
          id: restaurantId,
          restaurantId,
          ownerId: cleanOwnerUid || ""
        });
        showToast(cleanOwnerUid ? "Restaurant owner linked successfully." : "Restaurant owner unlinked.");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `restaurants/${restaurantId}`);
      }
    },
    [user, isAdmin, restaurants, showToast, syncEventToMongo]
  );
  const handleCreateCoupon = useCallback(async (couponInput) => {
    if (!user || !isAdmin) {
      throw new Error("Only Cravix Admin can create promo coupons.");
    }
    const cleanCode = normalizeCouponCode(couponInput.code);
    if (cleanCode.length < 3) {
      throw new Error("Coupon code must be at least 3 uppercase characters.");
    }
    const couponRef = doc(db, "coupons", cleanCode);
    const existingSnap = await getDoc(couponRef);
    if (existingSnap.exists()) {
      throw new Error(`Coupon "${cleanCode}" already exists.`);
    }
    const discountType = couponInput.discountType === "fixed" ? "fixed" : "percentage";
    const discountValue = clampNumber(
      Number(couponInput.discountValue),
      1,
      discountType === "fixed" ? 5000 : 90
    );
    const maxDiscountAmount = discountType === "fixed"
      ? Math.round(discountValue)
      : clampNumber(Math.round(Number(couponInput.maxDiscountAmount) || 0), 0, 5000);
    const minOrderAmount = clampNumber(Math.round(Number(couponInput.minOrderAmount) || 0), 0, 50000);
    const usageLimit = clampNumber(Math.round(Number(couponInput.usageLimit) || 0), 0, 1000000);
    try {
      await setDoc(couponRef, {
        code: cleanCode,
        title: clampString(couponInput.title, 80),
        description: clampString(couponInput.description, 180),
        discountType,
        discountValue,
        maxDiscountAmount,
        minOrderAmount,
        isActive: true,
        validFrom: new Date().toISOString(),
        validUntil: clampString(couponInput.validUntil || "2028-12-31T23:59:59Z", 40),
        usageLimit,
        usedCount: 0,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      void syncEventToMongo("coupon", {
        code: cleanCode,
        title: clampString(couponInput.title, 80),
        description: clampString(couponInput.description, 180),
        discountType,
        discountValue,
        maxDiscountAmount,
        minOrderAmount,
        isActive: true,
        validUntil: clampString(couponInput.validUntil || "2028-12-31T23:59:59Z", 40),
        usageLimit,
        usedCount: 0,
        createdByUid: user.uid
      });
      showToast(`Coupon ${cleanCode} published.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `coupons/${cleanCode}`);
    }
  }, [user, isAdmin, showToast, syncEventToMongo]);
  const handleToggleCouponActive = useCallback(async (coupon) => {
    if (!user || !isAdmin || !coupon?.code) return;
    const path = `coupons/${coupon.code}`;
    try {
      await updateDoc(doc(db, "coupons", coupon.code), {
        isActive: !coupon.isActive,
        updatedAt: serverTimestamp()
      });
      void syncEventToMongo("coupon", {
        ...coupon,
        isActive: !coupon.isActive
      });
      showToast(`Coupon ${coupon.code} ${!coupon.isActive ? "activated" : "paused"}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }, [user, isAdmin, showToast, syncEventToMongo]);
  const handleDeleteCoupon = useCallback(async (couponCode) => {
    if (!user || !isAdmin || !couponCode) return;
    const path = `coupons/${couponCode}`;
    try {
      await deleteDoc(doc(db, "coupons", couponCode));
      showToast(`Coupon ${couponCode} deleted.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, [user, isAdmin, showToast]);
  const handlePlaceOrder = async (payload) => {
    if (!user || !cartRestaurant || cart.length === 0) return;
    const activeUser = auth.currentUser || user;
    if (!auth.currentUser) {
      throw new Error("Your sign-in session expired. Please sign out and sign in again, then retry.");
    }
    if (isAdmin && (!isFirestoreSeeded || needsCatalogSync)) {
      void seedCatalogToFirestore(true);
    }
    const rawOrderItems = cart.slice(0, 20).map((c) => {
      const basePrice = Number(c.basePrice ?? c.item.price);
      const customizationTotal = Number(c.customizationTotal || 0);
      const unitPrice = Number(c.unitPrice ?? computeCustomizedUnitPrice(basePrice, customizationTotal));
      return {
        itemId: c.item.id,
        name: clampString(String(c.item.name || "").trim() || "Dish", 100),
        basePrice,
        customizationTotal,
        unitPrice,
        price: unitPrice,
        quantity: Number(c.quantity),
        isVeg: Boolean(c.item.isVeg),
        customizationKey: clampString(c.customizationKey || "default", 200),
        customizationSummary: clampString(c.customizationSummary || "", 220),
        selectedCustomizations: Array.isArray(c.selectedCustomizations) ? c.selectedCustomizations : []
      };
    });
    const menuItemsForRest =
      menuMap[cartRestaurant.id] ||
      getSeedMenuForRestaurant(cartRestaurant.id, cartRestaurant.locality || location.locality);
    const authoritativeItemsMap = new Map(menuItemsForRest.map((dish) => [dish.id, dish]));
    const localValidation = validateOrderCustomizations({
      items: rawOrderItems,
      authoritativeItemsMap
    });
    if (!localValidation.valid) {
      throw new Error(localValidation.error || "Unable to validate dish customizations.");
    }
    let verifiedItems = localValidation.verifiedItems;
    let subtotal = localValidation.subtotal;
    try {
      const idToken = await activeUser.getIdToken();
      const valRes = await fetch("/api/orders/validate-customizations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          restaurantId: cartRestaurant.id,
          city: location.city || cartRestaurant.city || "Bengaluru",
          items: rawOrderItems
        })
      });
      if (valRes.ok) {
        const valData = await valRes.json();
        if (valData && valData.valid && Array.isArray(valData.verifiedItems)) {
          verifiedItems = valData.verifiedItems;
          subtotal = Number(valData.subtotal ?? subtotal);
        } else if (valData && valData.valid === false) {
          throw new Error(valData.error || "Dish customization validation failed.");
        }
      } else if (valRes.status === 400) {
        const errData = await valRes.json().catch(() => null);
        throw new Error(errData?.error || "Dish customization pricing validation failed.");
      }
    } catch (valErr) {
      if (valErr instanceof Error && !valErr.message.includes("Failed to fetch")) {
        throw valErr;
      }
    }
    let validatedCoupon = null;
    if (payload.couponCode) {
      const normalizedCode = normalizeCouponCode(payload.couponCode);
      const couponSnap = await getDoc(doc(db, "coupons", normalizedCode));
      if (!couponSnap.exists()) {
        throw new Error(`Coupon "${normalizedCode}" no longer exists.`);
      }
      const couponCheck = validateCouponForOrder(
        { id: couponSnap.id, ...couponSnap.data() },
        subtotal
      );
      if (!couponCheck.valid) {
        throw new Error(couponCheck.reason);
      }
      validatedCoupon = couponCheck.coupon;
    }
    let resolvedRestaurantOwnerId = "platform_catalog";
    try {
      const liveRestSnap = await getDoc(doc(db, "restaurants", cartRestaurant.id));
      if (liveRestSnap.exists()) {
        const liveOwner = String(liveRestSnap.data()?.ownerId || "").trim();
        if (liveOwner && /^[a-zA-Z0-9_-]{1,128}$/.test(liveOwner)) {
          resolvedRestaurantOwnerId = liveOwner;
        }
      }
    } catch {
      resolvedRestaurantOwnerId = "platform_catalog";
    }
    const { deliveryFee, discount, taxes, totalAmount } = computeOrderBillBreakdown({
      subtotal,
      appliedCoupon: validatedCoupon
    });
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const orderRef = doc(db, "orders", orderId);
    const deliveryOtp = String(1000 + Math.floor(Math.random() * 9000));
    const isScheduled = payload.deliveryType === "scheduled" && Boolean(payload.scheduledFor) && Boolean(payload.scheduledSlotLabel);
    const restCoords = getRestaurantCoords(cartRestaurant);
    const userCoords = getLocalityCoords(location);
    const cleanDeliveryAddress = clampString(String(payload.deliveryAddress || ""), 240);
    const cleanCustomerPhone = clampString(String(payload.customerPhone || ""), 20);
    if (cleanDeliveryAddress.length < 5) {
      throw new Error("Please provide a complete delivery address (at least 5 characters).");
    }
    if (cleanCustomerPhone.length < 7) {
      throw new Error("Please enter a valid contact phone number (at least 7 digits).");
    }
    const orderDoc = {
      userId: activeUser.uid,
      customerName: clampString(
        (userProfile?.displayName || activeUser.displayName || "").trim() || "Customer",
        100
      ),
      restaurantId: cartRestaurant.id,
      restaurantOwnerId: resolvedRestaurantOwnerId,
      restaurantName: clampString(String(cartRestaurant.name || "").trim() || "Cravix Kitchen", 100),
      restaurantLocality: clampString(
        String(cartRestaurant.locality || location.locality || "").trim() || "Central",
        80
      ),
      restaurantLat: clampNumber(Number(restCoords.lat), -90, 90),
      restaurantLng: clampNumber(Number(restCoords.lng), -180, 180),
      deliveryLat: clampNumber(Number(userCoords.lat), -90, 90),
      deliveryLng: clampNumber(Number(userCoords.lng), -180, 180),
      deliveryCity: clampString(String(location.city || cartRestaurant.city || "").trim() || "Bengaluru", 60),
      deliveryAddress: cleanDeliveryAddress,
      customerPhone: cleanCustomerPhone,
      items: verifiedItems.map((vi) => ({
        itemId: vi.itemId,
        name: clampString(String(vi.name || "").trim() || "Dish", 100),
        basePrice: Number(vi.basePrice),
        customizationTotal: Number(vi.customizationTotal || 0),
        price: Number(vi.price),
        quantity: Number(vi.quantity),
        isVeg: Boolean(vi.isVeg),
        ...(vi.customizationKey ? { customizationKey: clampString(vi.customizationKey, 200) } : {}),
        ...(vi.customizationSummary ? { customizationSummary: clampString(vi.customizationSummary, 220) } : {}),
        ...(Array.isArray(vi.selectedCustomizations) && vi.selectedCustomizations.length > 0
          ? { selectedCustomizations: vi.selectedCustomizations }
          : {})
      })),
      subtotal,
      deliveryFee,
      taxes,
      discount,
      ...(validatedCoupon ? {
        couponCode: validatedCoupon.code,
        couponTitle: clampString(validatedCoupon.title || "", 80)
      } : {}),
      totalAmount,
      paymentMethod: payload.paymentMethod,
      paymentGateway: payload.paymentGateway === "Razorpay" ? "Razorpay" : "COD",
      paymentStatus: payload.paymentStatus === "paid" ? "paid" : "cod_pending",
      ...payload.paymentId ? { paymentId: clampString(String(payload.paymentId), 80) } : {},
      ...payload.paymentSummary ? { paymentSummary: clampString(String(payload.paymentSummary), 100) } : {},
      distributionStatus: payload.paymentStatus === "paid" ? "pending" : "cod_pending",
      status: "placed",
      assignmentStatus: "unassigned",
      rejectedRiderUids: [],
      deliveryOtp,
      deliveryType: isScheduled ? "scheduled" : "immediate",
      ...isScheduled ? {
        scheduledFor: clampString(payload.scheduledFor || "", 40),
        scheduledSlotLabel: clampString(payload.scheduledSlotLabel || "", 80)
      } : {},
      riderUid: "",
      riderName: "",
      riderPhone: "",
      etaMinutes: clampNumber(Math.round(cartRestaurant.deliveryTimeMins || 24), 0, 180),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    try {
      await setDoc(orderRef, orderDoc);
      if (validatedCoupon) {
        updateDoc(doc(db, "coupons", validatedCoupon.code), {
          usedCount: increment(1),
          updatedAt: serverTimestamp()
        }).catch((couponErr) => {
          if (!isAbortError(couponErr)) {
            console.warn("Non-blocking coupon redemption increment skipped:", couponErr);
          }
        });
      }
      void syncEventToMongo("order", {
        ...orderDoc,
        orderId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      void createAppNotification({
        recipientUid: orderDoc.restaurantOwnerId !== "platform_catalog" ? orderDoc.restaurantOwnerId : "",
        recipientRole: orderDoc.restaurantOwnerId !== "platform_catalog" ? "restaurant" : "admin",
        type: "order_placed",
        title: `New Order #${orderId.slice(-6).toUpperCase()}`,
        message: `${orderDoc.customerName} placed a ${formatCurrency(orderDoc.totalAmount)} order at ${orderDoc.restaurantName}.`,
        orderId,
        restaurantId: orderDoc.restaurantId,
        actorUid: activeUser.uid
      });
      if (payload.paymentStatus === "paid") {
        try {
          await distributeOrderPayment({ id: orderId, ...orderDoc });
        } catch (splitErr) {
          if (!isAbortError(splitErr)) {
            console.error("Automatic split after checkout failed:", splitErr);
          }
        }
      }
      const itemCount = orderDoc.items.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
      setCart([]);
      setCartRestaurant(null);
      setCartOpen(false);
      setActiveRestaurant(null);
      setFocusedOrderId(orderId);
      setCurrentView("orders");
      setOrderSuccessInfo({
        orderId,
        restaurantName: orderDoc.restaurantName,
        etaMinutes: orderDoc.etaMinutes,
        totalAmount: orderDoc.totalAmount,
        discount: orderDoc.discount,
        couponCode: orderDoc.couponCode || "",
        deliveryOtp,
        itemCount,
        deliveryCity: orderDoc.deliveryCity,
        deliveryAddress: orderDoc.deliveryAddress,
        deliveryType: orderDoc.deliveryType,
        scheduledSlotLabel: orderDoc.scheduledSlotLabel || "",
        paymentMethod: orderDoc.paymentMethod,
        paymentGateway: orderDoc.paymentGateway,
        paymentStatus: orderDoc.paymentStatus,
        paymentSummary: orderDoc.paymentSummary || "",
        paymentId: orderDoc.paymentId || ""
      });
      showToast(
        isScheduled && payload.scheduledSlotLabel
          ? payload.paymentStatus === "paid"
            ? `Payment confirmed via Razorpay! Order scheduled for ${payload.scheduledSlotLabel}.`
            : `Order scheduled for ${payload.scheduledSlotLabel}!`
          : payload.paymentStatus === "paid"
            ? "Payment confirmed via Razorpay! Live tracking is now active."
            : "Order placed! Live tracking is now active."
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
    }
  };
  const handleCancelOrder = async (orderId) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (targetOrder) {
      const check = canRoleTransitionOrder({
        order: targetOrder,
        nextStatus: "cancelled",
        userUid: user?.uid,
        accountRole,
        isAdmin
      });
      if (!check.allowed) {
        showToast(check.reason);
        return;
      }
    }
    const path = `orders/${orderId}`;
    try {
      await voidOrderDistributionIfPending(orderId, { status: "cancelled" });
      if (isAdmin && targetOrder?.riderUid) {
        const riderRef = doc(db, "deliveryPartners", targetOrder.riderUid);
        const riderSnap = await getDoc(riderRef);
        if (riderSnap.exists() && riderSnap.data().activeOrderId === orderId) {
          await updateDoc(riderRef, {
            activeOrderId: "",
            isAvailable: riderSnap.data().isOnline === true,
            updatedAt: serverTimestamp()
          });
        }
      }
      void syncEventToMongo("order", {
        ...(targetOrder || {}),
        orderId,
        userId: targetOrder?.userId || user?.uid,
        status: "cancelled",
        updatedAt: new Date().toISOString()
      });
      showToast("Order cancelled.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleRateOrder = useCallback(
    async (orderId, rating, review) => {
      if (!user) return;
      const cleanRating = Math.round(clampNumber(rating, 1, 5));
      const cleanReview = clampString(review, 300);
      const path = `orders/${orderId}`;
      try {
        await updateDoc(doc(db, "orders", orderId), {
          rating: cleanRating,
          review: cleanReview,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        void syncEventToMongo("order", {
          orderId,
          userId: user.uid,
          rating: cleanRating,
          review: cleanReview,
          reviewedAt: new Date().toISOString()
        });
        showToast("Thanks for rating your order!");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, showToast, syncEventToMongo]
  );
  const handleSubmitRestaurantReview = useCallback(
    async (restaurantId, { rating, comment }) => {
      if (!user) return;
      const cleanRating = Math.round(clampNumber(rating, 1, 5));
      const cleanComment = clampString(comment, 500);
      if (cleanComment.length < 3) {
        throw new Error("Please write a review of at least 3 characters.");
      }
      const authorName = clampString(
        (userProfile?.displayName || user.displayName || "").trim() || "Cravix Diner",
        80
      );
      const reviewPath = `restaurants/${restaurantId}/reviews/${user.uid}`;
      const reviewRef = doc(db, "restaurants", restaurantId, "reviews", user.uid);
      try {
        const existingSnap = await getDoc(reviewRef);
        if (existingSnap.exists()) {
          await updateDoc(reviewRef, {
            authorName,
            rating: cleanRating,
            comment: cleanComment,
            updatedAt: serverTimestamp()
          });
          showToast("Your restaurant review was updated.");
        } else {
          await setDoc(reviewRef, {
            userId: user.uid,
            authorName,
            restaurantId,
            rating: cleanRating,
            comment: cleanComment,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          showToast("Thanks for reviewing this restaurant!");
        }
        void syncEventToMongo("review", {
          restaurantId,
          userId: user.uid,
          authorName,
          rating: cleanRating,
          comment: cleanComment,
          updatedAt: new Date().toISOString()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, reviewPath);
      }
    },
    [user, userProfile, showToast, syncEventToMongo]
  );
  const handleDeleteRestaurantReview = useCallback(
    async (restaurantId) => {
      if (!user) return;
      const reviewPath = `restaurants/${restaurantId}/reviews/${user.uid}`;
      try {
        await deleteDoc(doc(db, "restaurants", restaurantId, "reviews", user.uid));
        showToast("Your restaurant review was removed.");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, reviewPath);
      }
    },
    [user, showToast]
  );
  const triggerAutoDispatchOffer = useCallback(
    async (orderInput, extraExcludedUids = [], priorEvent = null) => {
      if (!user || !orderInput?.id) return null;
      const orderId = orderInput.id;
      const orderRef = doc(db, "orders", orderId);
      const { pickup } = resolveOrderPickupAndDropCoords(orderInput);
      const actorRole = isAdmin ? "admin" : accountRole === "restaurant" ? "restaurant" : accountRole === "delivery_partner" ? "delivery_partner" : "system";
      const localExcluded = new Set(extraExcludedUids);

      for (let attempt = 0; attempt < 3; attempt += 1) {
        let freshPartners = deliveryPartnersRef.current;
        try {
          const fleetSnap = await getDocs(collection(db, "deliveryPartners"));
          freshPartners = fleetSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch {
          // fallback to snapshot ref
        }

        const baseExcluded = (Array.isArray(orderInput.rejectedRiderUids) ? orderInput.rejectedRiderUids : []).filter(
          (uid) => uid && !isSeededFleetPartnerId(uid)
        );
        const cleanExtra = (extraExcludedUids || []).filter((uid) => uid && !isSeededFleetPartnerId(uid));
        const combinedExcluded = Array.from(new Set([...baseExcluded, ...cleanExtra, ...Array.from(localExcluded)])).slice(-25);
        const ranked = rankEligiblePartners({
          partners: freshPartners,
          restaurantLat: pickup.lat,
          restaurantLng: pickup.lng,
          excludedRiderUids: combinedExcluded,
          cityFilter: orderInput.deliveryCity || "",
          preferLivePartners: true,
          includeSeeded: false
        });
        const topCandidate = ranked[0] || null;

        const txResult = await runTransaction(db, async (tx) => {
          const orderSnap = await tx.get(orderRef);
          if (!orderSnap.exists()) return { done: true, outcome: "missing" };
          const latestOrder = { id: orderSnap.id, ...orderSnap.data() };
          if (
            latestOrder.riderUid ||
            !["placed", "confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(latestOrder.status)
          ) {
            return { done: true, outcome: "already_assigned" };
          }
          const latestRejected = Array.from(
            new Set([
              ...(latestOrder.rejectedRiderUids || []).filter((uid) => uid && !isSeededFleetPartnerId(uid)),
              ...cleanExtra,
              ...Array.from(localExcluded).filter((uid) => uid && !isSeededFleetPartnerId(uid))
            ])
          ).slice(-25);

          let verifiedCandidate = null;
          if (topCandidate) {
            const partnerSnap = await tx.get(doc(db, "deliveryPartners", topCandidate.uid));
            if (partnerSnap.exists()) {
              const pData = partnerSnap.data();
              if (pData.isOnline === true && pData.isAvailable === true && !pData.activeOrderId && !latestRejected.includes(topCandidate.uid)) {
                verifiedCandidate = topCandidate;
              } else {
                return { done: false, retryUid: topCandidate.uid };
              }
            } else {
              return { done: false, retryUid: topCandidate.uid };
            }
          }

          if (priorEvent?.eventType) {
            const priorLogId = `log_${Date.now()}_p_${Math.random().toString(36).slice(2, 6)}`;
            tx.set(doc(db, "orders", orderId, "assignmentLogs", priorLogId), {
              orderId,
              eventType: priorEvent.eventType,
              riderUid: clampString(priorEvent.riderUid || "", 128),
              riderName: clampString(priorEvent.riderName || "", 80),
              actorUid: user.uid,
              actorRole,
              ...(typeof priorEvent.distanceKm === "number" && Number.isFinite(priorEvent.distanceKm)
                ? { distanceKm: clampNumber(priorEvent.distanceKm, 0, 500) }
                : {}),
              note: clampString(priorEvent.note || "", 240),
              createdAt: serverTimestamp()
            });
          }

          const orderSchemaIsValid = isExistingOrderSchemaValid(orderSnap.data());

          if (verifiedCandidate) {
            const expiresAtMs = Date.now() + OFFER_TIMEOUT_MS;
            const safeCandidateDist = clampNumber(verifiedCandidate.distanceKm, 0, 500);
            const estEta = clampNumber(Math.max(12, Math.round(12 + safeCandidateDist * 3)), 0, 180);
            const offerPatch = {
              status: "finding_partner",
              assignmentStatus: "offering",
              assignmentMode: "auto",
              pendingOfferRiderUid: verifiedCandidate.uid,
              pendingOfferRiderName: clampString(verifiedCandidate.displayName || "Delivery Partner", 80),
              pendingOfferDistanceKm: safeCandidateDist,
              offerExpiresAtMs: expiresAtMs,
              rejectedRiderUids: latestRejected,
              estimatedDistanceKm: safeCandidateDist,
              etaMinutes: estEta,
              updatedAt: serverTimestamp()
            };
            if (isAdmin && !orderSchemaIsValid) {
              tx.set(orderRef, buildSanitizedOrderPayload(orderSnap.data(), offerPatch, serverTimestamp()));
            } else {
              tx.update(orderRef, offerPatch);
            }
            const sentLogId = `log_${Date.now()}_s_${Math.random().toString(36).slice(2, 6)}`;
            tx.set(doc(db, "orders", orderId, "assignmentLogs", sentLogId), {
              orderId,
              eventType: "offer_sent",
              riderUid: verifiedCandidate.uid,
              riderName: clampString(verifiedCandidate.displayName || "Delivery Partner", 80),
              actorUid: user.uid,
              actorRole,
              distanceKm: safeCandidateDist,
              note: `30s GPS offer sent to nearest partner (${safeCandidateDist} km from pickup)`,
              createdAt: serverTimestamp()
            });
            return {
              done: true,
              outcome: "offered",
              candidate: { ...verifiedCandidate, distanceKm: safeCandidateDist },
              expiresAtMs,
              rejectedRiderUids: latestRejected,
              estEta
            };
          }

          const nonePatch = {
            status: "finding_partner",
            assignmentStatus: "no_partner_available",
            assignmentMode: "auto",
            pendingOfferRiderUid: "",
            pendingOfferRiderName: "",
            pendingOfferDistanceKm: 0,
            offerExpiresAtMs: 0,
            rejectedRiderUids: latestRejected,
            updatedAt: serverTimestamp()
          };
          if (isAdmin && !orderSchemaIsValid) {
            tx.set(orderRef, buildSanitizedOrderPayload(orderSnap.data(), nonePatch, serverTimestamp()));
          } else {
            tx.update(orderRef, nonePatch);
          }
          const noneLogId = `log_${Date.now()}_n_${Math.random().toString(36).slice(2, 6)}`;
          tx.set(doc(db, "orders", orderId, "assignmentLogs", noneLogId), {
            orderId,
            eventType: "no_partner_available",
            riderUid: "",
            riderName: "",
            actorUid: user.uid,
            actorRole,
            note: "No online available delivery partner nearby — Admin notified",
            createdAt: serverTimestamp()
          });
          return { done: true, outcome: "no_partner_available", rejectedRiderUids: latestRejected };
        });

        if (txResult.retryUid) {
          localExcluded.add(txResult.retryUid);
          continue;
        }

        if (priorEvent?.eventType) {
          void mirrorDispatchLogToMongo({
            orderId,
            eventType: priorEvent.eventType,
            riderUid: priorEvent.riderUid || "",
            riderName: priorEvent.riderName || "",
            actorRole,
            distanceKm: priorEvent.distanceKm,
            note: priorEvent.note || ""
          });
        }
        if (txResult.outcome === "offered" && txResult.candidate) {
          void mirrorDispatchLogToMongo({
            orderId,
            eventType: "offer_sent",
            riderUid: txResult.candidate.uid,
            riderName: txResult.candidate.displayName,
            actorRole,
            distanceKm: txResult.candidate.distanceKm,
            note: `30s GPS offer sent to nearest partner (${txResult.candidate.distanceKm} km from pickup)`
          });
          void syncEventToMongo("order", {
            ...orderInput,
            orderId,
            status: "finding_partner",
            assignmentStatus: "offering",
            assignmentMode: "auto",
            pendingOfferRiderUid: txResult.candidate.uid,
            pendingOfferRiderName: txResult.candidate.displayName,
            pendingOfferDistanceKm: txResult.candidate.distanceKm,
            offerExpiresAtMs: txResult.expiresAtMs,
            rejectedRiderUids: txResult.rejectedRiderUids,
            estimatedDistanceKm: txResult.candidate.distanceKm,
            etaMinutes: txResult.estEta,
            updatedAt: new Date().toISOString()
          });
        } else if (txResult.outcome === "no_partner_available") {
          void mirrorDispatchLogToMongo({
            orderId,
            eventType: "no_partner_available",
            actorRole,
            note: "No online available delivery partner nearby — Admin notified"
          });
          void syncEventToMongo("order", {
            ...orderInput,
            orderId,
            status: "finding_partner",
            assignmentStatus: "no_partner_available",
            assignmentMode: "auto",
            pendingOfferRiderUid: "",
            pendingOfferRiderName: "",
            offerExpiresAtMs: 0,
            rejectedRiderUids: txResult.rejectedRiderUids,
            updatedAt: new Date().toISOString()
          });
        }
        return txResult;
      }
      return null;
    },
    [user, isAdmin, accountRole, mirrorDispatchLogToMongo, syncEventToMongo]
  );

  useEffect(() => {
    if (!user || needsRegistration || (!isAdmin && !isApprovedPartner)) {
      return undefined;
    }
    const candidates = orders.filter(
      (o) =>
        o.status === "finding_partner" &&
        !o.riderUid &&
        o.pendingOfferRiderUid &&
        Number(o.offerExpiresAtMs) > 0 &&
        (isAdmin ||
          (accountRole === "restaurant" &&
            (o.restaurantOwnerId === user.uid || ownedRestaurantIdsRef.current.has(o.restaurantId))) ||
          (accountRole === "delivery_partner" && o.pendingOfferRiderUid === user.uid))
    );
    if (candidates.length === 0) return undefined;

    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const ord of candidates) {
        if (now < Number(ord.offerExpiresAtMs) + 1500) continue;
        const lockKey = `${ord.id}:${ord.offerExpiresAtMs}`;
        if (timeoutEscalatingRef.current.has(lockKey)) continue;
        timeoutEscalatingRef.current.add(lockKey);
        triggerAutoDispatchOffer(ord, [ord.pendingOfferRiderUid], {
          eventType: "offer_timeout",
          riderUid: ord.pendingOfferRiderUid,
          riderName: ord.pendingOfferRiderName || "",
          distanceKm: ord.pendingOfferDistanceKm,
          note: "30s response window expired — auto-escalated to next nearest partner"
        }).catch(() => {
          timeoutEscalatingRef.current.delete(lockKey);
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [orders, user, needsRegistration, isAdmin, isApprovedPartner, accountRole, triggerAutoDispatchOffer]);

  const handleToggleDeliveryOnline = useCallback(
    async (nextOnline) => {
      if (!user || accountRole !== "delivery_partner" || !isApprovedPartner) return;
      if (!nextOnline && myPartnerPresence?.activeOrderId) {
        throw new Error("Complete your active delivery before going offline.");
      }
      const partnerRef = doc(db, "deliveryPartners", user.uid);
      const iso = new Date().toISOString();
      const baseCoords = getLocalityCoords(location);
      const snap = await getDoc(partnerRef);
      if (!snap.exists()) {
        const payload = {
          uid: user.uid,
          displayName: clampString(userProfile?.displayName || user.displayName || "Delivery Partner", 100),
          phone: clampString(userProfile?.phone || "", 20),
          vehicleType: clampString(userProfile?.vehicleType || "Two-Wheeler", 60),
          city: clampString(userProfile?.savedCity || location.city || "Bengaluru", 60),
          locality: clampString(userProfile?.savedLocality || location.locality || "Indiranagar", 80),
          lat: baseCoords.lat,
          lng: baseCoords.lng,
          isOnline: Boolean(nextOnline),
          isAvailable: Boolean(nextOnline),
          activeOrderId: "",
          locationUpdatedAt: iso
        };
        await setDoc(partnerRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        void syncEventToMongo("deliveryPartner", payload);
      } else {
        const cur = snap.data();
        const hasActive = Boolean(cur.activeOrderId && String(cur.activeOrderId).trim() !== "");
        if (!nextOnline && hasActive) {
          throw new Error("Complete your active delivery before going offline.");
        }
        await updateDoc(partnerRef, {
          isOnline: Boolean(nextOnline),
          isAvailable: nextOnline ? !hasActive : false,
          updatedAt: serverTimestamp()
        });
        void syncEventToMongo("deliveryPartner", {
          ...cur,
          isOnline: Boolean(nextOnline),
          isAvailable: nextOnline ? !hasActive : false
        });
      }
      showToast(nextOnline ? "You are now Online and visible to nearest dispatch." : "You are now Offline.");
    },
    [user, accountRole, isApprovedPartner, myPartnerPresence, location, userProfile, showToast, syncEventToMongo]
  );

  const handleRefreshDeliveryGps = useCallback(async () => {
    if (!user || accountRole !== "delivery_partner" || !isApprovedPartner) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToast("Browser GPS unavailable; using saved locality pin.");
      return;
    }
    await new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const nextLat = Number(pos.coords.latitude.toFixed(6));
          const nextLng = Number(pos.coords.longitude.toFixed(6));
          const iso = new Date().toISOString();
          try {
            await updateDoc(doc(db, "deliveryPartners", user.uid), {
              lat: nextLat,
              lng: nextLng,
              locationUpdatedAt: iso,
              updatedAt: serverTimestamp()
            });
            setGpsStatus(`Live GPS (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
            showToast("Live GPS ping updated.");
          } catch {
          }
          resolve();
        },
        () => {
          showToast("Location permission denied; using saved locality hub coordinates.");
          resolve();
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }, [user, accountRole, isApprovedPartner, showToast]);

  const handlePartnerAcceptOffer = useCallback(
    async (order) => {
      if (!user || !order?.id) return;
      if (!isAdmin && (!isApprovedPartner || accountRole !== "delivery_partner")) {
        throw new Error("Only approved delivery partners can accept dispatch offers.");
      }
      const orderRef = doc(db, "orders", order.id);
      const partnerRef = doc(db, "deliveryPartners", user.uid);
      const distRef = doc(db, "paymentDistributions", order.id);
      const deliveryTxRef = doc(db, "paymentTransactions", `${order.id}_delivery`);
      const resolvedRiderName = clampString(
        userProfile?.displayName || user.displayName || "Delivery Partner",
        80
      );
      const resolvedRiderPhone = clampString(userProfile?.phone || "", 20);
      const prePartnerSnap = await getDoc(partnerRef);
      if (!prePartnerSnap.exists()) {
        const initCity = clampString(userProfile?.savedCity || location.city || "Bengaluru", 60);
        const initLocality = clampString(userProfile?.savedLocality || location.locality || "Indiranagar", 80);
        const initCoords = getLocalityCoords({ city: initCity, locality: initLocality });
        await setDoc(partnerRef, {
          uid: user.uid,
          displayName: resolvedRiderName,
          phone: resolvedRiderPhone,
          vehicleType: clampString(userProfile?.vehicleType || "Motorcycle / Scooter", 60),
          city: initCity,
          locality: initLocality,
          lat: initCoords.lat,
          lng: initCoords.lng,
          isOnline: true,
          isAvailable: true,
          activeOrderId: "",
          locationUpdatedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else if (prePartnerSnap.data().activeOrderId && prePartnerSnap.data().activeOrderId !== order.id) {
        const oldOrdSnap = await getDoc(doc(db, "orders", prePartnerSnap.data().activeOrderId)).catch(() => null);
        if (
          !oldOrdSnap ||
          !oldOrdSnap.exists() ||
          ["delivered", "cancelled"].includes(oldOrdSnap.data().status) ||
          (oldOrdSnap.data().riderUid && oldOrdSnap.data().riderUid !== user.uid)
        ) {
          await updateDoc(partnerRef, {
            activeOrderId: "",
            isOnline: true,
            isAvailable: true,
            updatedAt: serverTimestamp()
          });
        }
      }
      await runTransaction(db, async (tx) => {
        const [orderSnap, partnerSnap, distSnap, txSnap] = await Promise.all([
          tx.get(orderRef),
          tx.get(partnerRef),
          tx.get(distRef),
          tx.get(deliveryTxRef)
        ]);
        if (!orderSnap.exists()) throw new Error("Order no longer exists.");
        if (!partnerSnap.exists()) throw new Error("Partner GPS profile not initialized yet.");
        const ord = orderSnap.data();
        const pData = partnerSnap.data();
        if (ord.status !== "finding_partner" || ord.riderUid) {
          throw new Error("Order was already assigned to another rider.");
        }
        if (ord.pendingOfferRiderUid !== user.uid) {
          throw new Error("This delivery offer expired or was rotated to another rider.");
        }
        if (pData.activeOrderId) {
          throw new Error("Finish your active delivery before accepting a new request.");
        }
        tx.update(partnerRef, {
          activeOrderId: order.id,
          isOnline: true,
          isAvailable: false,
          updatedAt: serverTimestamp()
        });
        tx.update(orderRef, {
          status: "partner_assigned",
          assignmentStatus: "assigned",
          assignmentMode: "auto",
          pendingOfferRiderUid: "",
          pendingOfferRiderName: "",
          offerExpiresAtMs: 0,
          riderUid: user.uid,
          riderName: resolvedRiderName,
          riderPhone: resolvedRiderPhone,
          etaMinutes: clampNumber(Math.max(12, Math.round(Number(ord.etaMinutes) || 18)), 0, 180),
          assignedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        if (distSnap.exists() && (!distSnap.data().riderUid || distSnap.data().riderUid === user.uid)) {
          tx.update(distRef, {
            riderUid: user.uid,
            riderName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        if (txSnap.exists() && txSnap.data().settlementStatus === "pending" && (!txSnap.data().recipientUid || txSnap.data().recipientUid === user.uid)) {
          tx.update(deliveryTxRef, {
            recipientUid: user.uid,
            recipientScope: `delivery:${user.uid}`,
            recipientName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        const logId = `log_${Date.now()}_acc_${Math.random().toString(36).slice(2, 6)}`;
        tx.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
          orderId: order.id,
          eventType: "offer_accepted",
          riderUid: user.uid,
          riderName: resolvedRiderName,
          actorUid: user.uid,
          actorRole: "delivery_partner",
          ...(typeof ord.pendingOfferDistanceKm === "number" && Number.isFinite(ord.pendingOfferDistanceKm)
            ? { distanceKm: clampNumber(ord.pendingOfferDistanceKm, 0, 500) }
            : {}),
          note: "Partner accepted dispatch offer within window",
          createdAt: serverTimestamp()
        });
      });
      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "offer_accepted",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        actorRole: "delivery_partner",
        distanceKm: order.pendingOfferDistanceKm,
        note: "Partner accepted dispatch offer within window"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "partner_assigned",
        assignmentStatus: "assigned",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        riderPhone: resolvedRiderPhone,
        updatedAt: new Date().toISOString()
      });
      void createAppNotification({
        recipientUid: order.userId,
        recipientRole: "customer",
        type: "dispatch_assigned",
        title: `Rider Assigned · #${order.id.slice(-6).toUpperCase()}`,
        message: `${resolvedRiderName} accepted your delivery from ${order.restaurantName}.`,
        orderId: order.id,
        restaurantId: order.restaurantId,
        actorUid: user.uid
      });
      showToast(`Accepted pickup #${order.id.slice(-6).toUpperCase()}! Head to ${order.restaurantName}.`);
    },
    [user, isAdmin, isApprovedPartner, accountRole, userProfile, mirrorDispatchLogToMongo, syncEventToMongo, showToast]
  );

  const handlePartnerClaimOpenOrder = useCallback(
    async (order) => {
      if (!user || !order?.id) return;
      if (!isAdmin && (!isApprovedPartner || accountRole !== "delivery_partner")) {
        throw new Error("Only approved delivery partners can accept open orders.");
      }
      const orderRef = doc(db, "orders", order.id);
      const partnerRef = doc(db, "deliveryPartners", user.uid);
      const distRef = doc(db, "paymentDistributions", order.id);
      const deliveryTxRef = doc(db, "paymentTransactions", `${order.id}_delivery`);
      const resolvedRiderName = clampString(
        userProfile?.displayName || user.displayName || "Delivery Partner",
        80
      );
      const resolvedRiderPhone = clampString(userProfile?.phone || "", 20);

      const prePartnerSnap = await getDoc(partnerRef);
      if (!prePartnerSnap.exists()) {
        const initCity = clampString(userProfile?.savedCity || location.city || "Bengaluru", 60);
        const initLocality = clampString(userProfile?.savedLocality || location.locality || "Indiranagar", 80);
        const initCoords = getLocalityCoords({ city: initCity, locality: initLocality });
        await setDoc(partnerRef, {
          uid: user.uid,
          displayName: resolvedRiderName,
          phone: resolvedRiderPhone,
          vehicleType: clampString(userProfile?.vehicleType || "Motorcycle / Scooter", 60),
          city: initCity,
          locality: initLocality,
          lat: initCoords.lat,
          lng: initCoords.lng,
          isOnline: true,
          isAvailable: true,
          activeOrderId: "",
          locationUpdatedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else if (prePartnerSnap.data().activeOrderId && prePartnerSnap.data().activeOrderId !== order.id) {
        const oldOrdSnap = await getDoc(doc(db, "orders", prePartnerSnap.data().activeOrderId)).catch(() => null);
        if (
          !oldOrdSnap ||
          !oldOrdSnap.exists() ||
          ["delivered", "cancelled"].includes(oldOrdSnap.data().status) ||
          (oldOrdSnap.data().riderUid && oldOrdSnap.data().riderUid !== user.uid)
        ) {
          await updateDoc(partnerRef, {
            activeOrderId: "",
            isOnline: true,
            isAvailable: true,
            updatedAt: serverTimestamp()
          });
        }
      }

      await runTransaction(db, async (tx) => {
        const [orderSnap, partnerSnap, distSnap, txSnap] = await Promise.all([
          tx.get(orderRef),
          tx.get(partnerRef),
          tx.get(distRef),
          tx.get(deliveryTxRef)
        ]);
        if (!orderSnap.exists()) throw new Error("Order no longer exists.");
        if (!partnerSnap.exists()) throw new Error("Partner GPS profile not initialized yet.");
        const ord = orderSnap.data();
        const pData = partnerSnap.data();
        if (!["confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(ord.status) || ord.riderUid) {
          throw new Error("Order was already assigned to another delivery partner.");
        }
        const offerUid = String(ord.pendingOfferRiderUid || "");
        const offerExpired = Number(ord.offerExpiresAtMs || 0) > 0 && Date.now() >= Number(ord.offerExpiresAtMs);
        const canClaim =
          !offerUid ||
          offerUid === user.uid ||
          offerUid.startsWith("dp_seed_") ||
          ord.assignmentStatus === "no_partner_available" ||
          offerExpired;
        if (!canClaim) {
          throw new Error("This order is currently being offered to another nearby rider.");
        }
        if (pData.activeOrderId) {
          throw new Error("Finish your current active delivery before taking another order.");
        }
        tx.update(partnerRef, {
          activeOrderId: order.id,
          isOnline: true,
          isAvailable: false,
          updatedAt: serverTimestamp()
        });
        tx.update(orderRef, {
          status: "partner_assigned",
          assignmentStatus: "assigned",
          assignmentMode: "manual",
          pendingOfferRiderUid: "",
          pendingOfferRiderName: "",
          offerExpiresAtMs: 0,
          riderUid: user.uid,
          riderName: resolvedRiderName,
          riderPhone: resolvedRiderPhone,
          etaMinutes: clampNumber(Math.max(12, Math.round(Number(ord.etaMinutes) || 18)), 0, 180),
          assignedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        if (distSnap.exists() && (!distSnap.data().riderUid || distSnap.data().riderUid === user.uid)) {
          tx.update(distRef, {
            riderUid: user.uid,
            riderName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        if (txSnap.exists() && txSnap.data().settlementStatus === "pending" && (!txSnap.data().recipientUid || txSnap.data().recipientUid === user.uid)) {
          tx.update(deliveryTxRef, {
            recipientUid: user.uid,
            recipientScope: `delivery:${user.uid}`,
            recipientName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        const logId = `log_${Date.now()}_clm_${Math.random().toString(36).slice(2, 6)}`;
        tx.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
          orderId: order.id,
          eventType: "offer_accepted",
          riderUid: user.uid,
          riderName: resolvedRiderName,
          actorUid: user.uid,
          actorRole: "delivery_partner",
          note: "Delivery partner accepted open order from dispatch board",
          createdAt: serverTimestamp()
        });
      });

      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "offer_accepted",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        actorRole: "delivery_partner",
        note: "Delivery partner accepted open order from dispatch board"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "partner_assigned",
        assignmentStatus: "assigned",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        riderPhone: resolvedRiderPhone,
        updatedAt: new Date().toISOString()
      });
      void createAppNotification({
        recipientUid: order.userId,
        recipientRole: "customer",
        type: "dispatch_assigned",
        title: `Rider Assigned · #${order.id.slice(-6).toUpperCase()}`,
        message: `${resolvedRiderName} took your delivery from ${order.restaurantName}.`,
        orderId: order.id,
        restaurantId: order.restaurantId,
        actorUid: user.uid
      });
      showToast(`Order #${order.id.slice(-6).toUpperCase()} accepted! Head to ${order.restaurantName} for pickup.`);
    },
    [user, isAdmin, isApprovedPartner, accountRole, userProfile, location.city, location.locality, mirrorDispatchLogToMongo, syncEventToMongo, showToast]
  );

  const handlePartnerRejectOffer = useCallback(
    async (order) => {
      if (!user || !order?.id) return;
      const result = await triggerAutoDispatchOffer(order, [user.uid], {
        eventType: "offer_rejected",
        riderUid: user.uid,
        riderName: clampString(userProfile?.displayName || user.displayName || "Delivery Partner", 80),
        ...(typeof order.pendingOfferDistanceKm === "number" && Number.isFinite(order.pendingOfferDistanceKm)
          ? { distanceKm: clampNumber(order.pendingOfferDistanceKm, 0, 500) }
          : {}),
        note: "Partner declined offer — auto-retrying next nearest partner"
      });
      if (result?.outcome === "offered") {
        showToast("Offer declined. Reassigned search to next nearest partner.");
      } else {
        showToast("Offer declined. Admin alerted as no other partner is currently free.");
      }
    },
    [user, userProfile, triggerAutoDispatchOffer, showToast]
  );

  const handlePartnerReachedRestaurant = useCallback(
    async (order) => {
      if (!user || !order?.id) return;
      const check = canRoleTransitionOrder({
        order,
        nextStatus: "partner_reached",
        userUid: user.uid,
        accountRole,
        isAdmin
      });
      if (!check.allowed) {
        showToast(check.reason);
        return;
      }
      const orderRef = doc(db, "orders", order.id);
      const logId = `log_${Date.now()}_reach_${Math.random().toString(36).slice(2, 6)}`;
      const batch = writeBatch(db);
      batch.update(orderRef, {
        status: "partner_reached",
        reachedRestaurantAt: serverTimestamp(),
        etaMinutes: clampNumber(Math.max(10, Math.round(Number(order.etaMinutes) || 14) - 2), 0, 180),
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
        orderId: order.id,
        eventType: "partner_reached",
        riderUid: user.uid,
        riderName: clampString(userProfile?.displayName || user.displayName || order.riderName || "Delivery Partner", 80),
        actorUid: user.uid,
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Delivery partner arrived at restaurant kitchen",
        createdAt: serverTimestamp()
      });
      await batch.commit();
      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "partner_reached",
        riderUid: user.uid,
        riderName: order.riderName || user.displayName || "Delivery Partner",
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Delivery partner arrived at restaurant kitchen"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "partner_reached",
        updatedAt: new Date().toISOString()
      });
      showToast(`Marked arrived at ${order.restaurantName}.`);
    },
    [user, accountRole, isAdmin, userProfile, mirrorDispatchLogToMongo, syncEventToMongo, showToast]
  );

  const handleAdminAssignPartner = useCallback(
    async (order, partner, isReassign = false) => {
      if (!user || !isAdmin) {
        throw new Error("Only Cravix Admin can manually assign or reassign delivery partners.");
      }
      if (!order?.id || !partner?.uid) {
        throw new Error("Select a valid order and delivery partner.");
      }
      const orderRef = doc(db, "orders", order.id);
      const newPartnerRef = doc(db, "deliveryPartners", partner.uid);
      const oldPartnerRef = order.riderUid && order.riderUid !== partner.uid ? doc(db, "deliveryPartners", order.riderUid) : null;
      const distRef = doc(db, "paymentDistributions", order.id);
      const deliveryTxRef = doc(db, "paymentTransactions", `${order.id}_delivery`);
      const resolvedRiderName = clampString(partner.displayName || "Delivery Partner", 80);
      const resolvedRiderPhone = clampString(partner.phone || "", 20);
      const { pickup } = resolveOrderPickupAndDropCoords(order);
      const rankedOne = rankEligiblePartners({
        partners: [partner],
        restaurantLat: pickup.lat,
        restaurantLng: pickup.lng
      })[0];
      const estDistanceKm = clampNumber(rankedOne ? rankedOne.distanceKm : Number(order.estimatedDistanceKm || 2), 0, 500);

      const prePartnerSnap = await getDoc(newPartnerRef);
      if (!prePartnerSnap.exists()) {
        const cleanCity = clampString(partner.city || order.deliveryCity || "Bengaluru", 60) || "Bengaluru";
        const cleanLocality = clampString(partner.locality || order.restaurantLocality || "Indiranagar", 80) || "Indiranagar";
        const fallbackCoords = getLocalityCoords({ city: cleanCity, locality: cleanLocality });
        await setDoc(newPartnerRef, {
          uid: partner.uid,
          displayName: resolvedRiderName,
          ...(resolvedRiderPhone ? { phone: resolvedRiderPhone } : {}),
          vehicleType: clampString(partner.vehicleType || "Two-Wheeler", 60) || "Two-Wheeler",
          city: cleanCity,
          locality: cleanLocality,
          lat: typeof partner.lat === "number" && Number.isFinite(partner.lat) ? partner.lat : fallbackCoords.lat,
          lng: typeof partner.lng === "number" && Number.isFinite(partner.lng) ? partner.lng : fallbackCoords.lng,
          isOnline: true,
          isAvailable: true,
          activeOrderId: "",
          locationUpdatedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      await runTransaction(db, async (tx) => {
        const orderSnap = await tx.get(orderRef);
        const newPartnerSnap = await tx.get(newPartnerRef);
        const oldPartnerSnap = oldPartnerRef ? await tx.get(oldPartnerRef) : null;
        const distSnap = await tx.get(distRef);
        const txSnap = await tx.get(deliveryTxRef);

        if (!orderSnap.exists()) throw new Error("Order not found.");
        const ord = orderSnap.data();
        if (["picked_up", "out_for_delivery", "delivered", "cancelled"].includes(ord.status)) {
          throw new Error("Cannot reassign once order is picked up or completed.");
        }
        if (!newPartnerSnap.exists()) {
          throw new Error("Selected delivery partner profile not found.");
        }
        const pData = newPartnerSnap.data();
        let hasGenuineActiveOrder = false;
        if (pData.activeOrderId && pData.activeOrderId !== order.id) {
          const busyOrderSnap = await tx.get(doc(db, "orders", pData.activeOrderId));
          if (busyOrderSnap.exists() && !["delivered", "cancelled"].includes(busyOrderSnap.data().status)) {
            hasGenuineActiveOrder = true;
          }
        }
        if (pData.isOnline !== true) {
          throw new Error(`${resolvedRiderName} is currently offline and cannot accept deliveries.`);
        }
        if (hasGenuineActiveOrder) {
          throw new Error(`${resolvedRiderName} is currently busy with active order #${pData.activeOrderId.slice(-6).toUpperCase()}.`);
        }

        if (oldPartnerSnap && oldPartnerSnap.exists() && oldPartnerSnap.data().activeOrderId === order.id) {
          tx.update(oldPartnerRef, {
            activeOrderId: "",
            isAvailable: oldPartnerSnap.data().isOnline === true,
            updatedAt: serverTimestamp()
          });
        }
        tx.update(newPartnerRef, {
          activeOrderId: order.id,
          isOnline: true,
          isAvailable: false,
          updatedAt: serverTimestamp()
        });
        const assignPatch = {
          status: "partner_assigned",
          assignmentStatus: "manual_assigned",
          assignmentMode: "manual",
          pendingOfferRiderUid: "",
          pendingOfferRiderName: "",
          offerExpiresAtMs: 0,
          estimatedDistanceKm: estDistanceKm,
          riderUid: partner.uid,
          riderName: resolvedRiderName,
          riderPhone: resolvedRiderPhone,
          etaMinutes: clampNumber(Math.max(12, Math.round(12 + estDistanceKm * 3)), 0, 180),
          assignedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };
        if (isExistingOrderSchemaValid(ord)) {
          tx.update(orderRef, assignPatch);
        } else {
          tx.set(orderRef, buildSanitizedOrderPayload(ord, assignPatch, serverTimestamp()));
        }
        if (distSnap.exists()) {
          tx.update(distRef, {
            riderUid: partner.uid,
            riderName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        if (txSnap.exists() && txSnap.data().settlementStatus === "pending") {
          tx.update(deliveryTxRef, {
            recipientUid: partner.uid,
            recipientScope: `delivery:${partner.uid}`,
            recipientName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
        const logId = `log_${Date.now()}_adm_${Math.random().toString(36).slice(2, 6)}`;
        tx.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
          orderId: order.id,
          eventType: isReassign ? "reassigned" : "manual_assigned",
          riderUid: partner.uid,
          riderName: resolvedRiderName,
          actorUid: user.uid,
          actorRole: "admin",
          distanceKm: estDistanceKm,
          note: isReassign
            ? `Admin reassigned from ${order.riderName || "previous rider"} to ${resolvedRiderName}`
            : `Admin manually assigned ${resolvedRiderName} (${estDistanceKm} km away)`,
          createdAt: serverTimestamp()
        });
      });

      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: isReassign ? "reassigned" : "manual_assigned",
        riderUid: partner.uid,
        riderName: resolvedRiderName,
        actorRole: "admin",
        distanceKm: estDistanceKm,
        note: isReassign ? `Admin reassigned to ${resolvedRiderName}` : `Admin manually assigned ${resolvedRiderName}`
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "partner_assigned",
        assignmentStatus: "manual_assigned",
        assignmentMode: "manual",
        riderUid: partner.uid,
        riderName: resolvedRiderName,
        riderPhone: resolvedRiderPhone,
        updatedAt: new Date().toISOString()
      });
      void createAppNotification({
        recipientUid: partner.uid,
        recipientRole: "delivery_partner",
        type: "dispatch_assigned",
        title: `Manual Assignment · #${order.id.slice(-6).toUpperCase()}`,
        message: `Admin assigned pickup from ${order.restaurantName} (${estDistanceKm} km away).`,
        orderId: order.id,
        restaurantId: order.restaurantId,
        actorUid: user.uid
      });
      void createAppNotification({
        recipientUid: order.userId,
        recipientRole: "customer",
        type: "dispatch_assigned",
        title: `Rider Assigned · #${order.id.slice(-6).toUpperCase()}`,
        message: `${resolvedRiderName} has been assigned to deliver your order.`,
        orderId: order.id,
        restaurantId: order.restaurantId,
        actorUid: user.uid
      });
      showToast(`${isReassign ? "Reassigned" : "Assigned"} #${order.id.slice(-6).toUpperCase()} to ${resolvedRiderName}.`);
    },
    [user, isAdmin, mirrorDispatchLogToMongo, syncEventToMongo, showToast]
  );

  const handleDeliveryAcceptPickup = async (order) => {
    if (!user) return;
    if (!isAdmin && !isApprovedPartner) {
      showToast("Your delivery partner account requires Cravix Admin approval.");
      return;
    }
    const check = canRoleTransitionOrder({
      order,
      nextStatus: "picked_up",
      userUid: user.uid,
      accountRole,
      isAdmin
    });
    if (!check.allowed) {
      showToast(check.reason);
      return;
    }
    const path = `orders/${order.id}`;
    const resolvedRiderName = clampString(
      userProfile?.displayName || user.displayName || order.riderName || "Delivery Partner",
      80
    );
    const resolvedRiderPhone = clampString(userProfile?.phone || order.riderPhone || "", 20);
    try {
      const distRef = doc(db, "paymentDistributions", order.id);
      const deliveryTxRef = doc(db, "paymentTransactions", `${order.id}_delivery`);
      const [distSnap, deliveryTxSnap] = await Promise.all([
        getDoc(distRef),
        getDoc(deliveryTxRef)
      ]);
      const batch = writeBatch(db);
      const isLegacyReady = order.status === "ready_for_pickup";
      batch.update(doc(db, "orders", order.id), {
        status: "picked_up",
        pickedUpAt: serverTimestamp(),
        ...(isLegacyReady ? {
          riderUid: user.uid,
          riderName: resolvedRiderName,
          riderPhone: resolvedRiderPhone
        } : {}),
        etaMinutes: 14,
        updatedAt: serverTimestamp()
      });
      if (distSnap.exists()) {
        const dData = distSnap.data();
        if (!dData.riderUid || dData.riderUid === user.uid) {
          batch.update(distRef, {
            riderUid: user.uid,
            riderName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
      }
      if (deliveryTxSnap.exists()) {
        const txData = deliveryTxSnap.data();
        if (
          txData.settlementStatus === "pending" &&
          (!txData.recipientUid || txData.recipientUid === user.uid)
        ) {
          batch.update(deliveryTxRef, {
            recipientUid: user.uid,
            recipientScope: `delivery:${user.uid}`,
            recipientName: resolvedRiderName,
            updatedAt: serverTimestamp()
          });
        }
      }
      const logId = `log_${Date.now()}_pk_${Math.random().toString(36).slice(2, 6)}`;
      batch.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
        orderId: order.id,
        eventType: "picked_up",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        actorUid: user.uid,
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Order picked up from restaurant",
        createdAt: serverTimestamp()
      });
      await batch.commit();
      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "picked_up",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Order picked up from restaurant"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "picked_up",
        riderUid: user.uid,
        riderName: resolvedRiderName,
        riderPhone: resolvedRiderPhone,
        etaMinutes: 14,
        updatedAt: new Date().toISOString()
      });
      showToast(`Picked up order #${order.id.slice(-6).toUpperCase()} from kitchen.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleDeliveryStartTrip = async (order) => {
    if (!user) return;
    if (!isAdmin && !isApprovedPartner) {
      showToast("Your delivery partner account requires Cravix Admin approval.");
      return;
    }
    const check = canRoleTransitionOrder({
      order,
      nextStatus: "out_for_delivery",
      userUid: user.uid,
      accountRole,
      isAdmin
    });
    if (!check.allowed) {
      showToast(check.reason);
      return;
    }
    const path = `orders/${order.id}`;
    try {
      const logId = `log_${Date.now()}_ofd_${Math.random().toString(36).slice(2, 6)}`;
      const batch = writeBatch(db);
      batch.update(doc(db, "orders", order.id), {
        status: "out_for_delivery",
        etaMinutes: 10,
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
        orderId: order.id,
        eventType: "out_for_delivery",
        riderUid: user.uid,
        riderName: clampString(order.riderName || user.displayName || "Delivery Partner", 80),
        actorUid: user.uid,
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Partner started delivery route to customer",
        createdAt: serverTimestamp()
      });
      await batch.commit();
      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "out_for_delivery",
        riderUid: user.uid,
        riderName: order.riderName || user.displayName || "Delivery Partner",
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Partner started delivery route to customer"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "out_for_delivery",
        etaMinutes: 10,
        updatedAt: new Date().toISOString()
      });
      showToast(`Order #${order.id.slice(-6).toUpperCase()} is now Out for Delivery!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleDeliveryMarkDelivered = async (order) => {
    if (!user) return;
    if (!isAdmin && !isApprovedPartner) {
      showToast("Your delivery partner account requires Cravix Admin approval.");
      return;
    }
    const check = canRoleTransitionOrder({
      order,
      nextStatus: "delivered",
      userUid: user.uid,
      accountRole,
      isAdmin
    });
    if (!check.allowed) {
      showToast(check.reason);
      return;
    }
    const path = `orders/${order.id}`;
    try {
      const distRef = doc(db, "paymentDistributions", order.id);
      const existingDistSnap = await getDoc(distRef);
      let splitPayload = null;
      const riderUidToRelease = order.riderUid || (isAdmin ? "" : user.uid);
      const resolvedRiderName = clampString(
        !riderUidToRelease
          ? order.riderName || "Platform Fulfilled"
          : (isAdmin && order.riderName ? order.riderName : null) || userProfile?.displayName || user.displayName || order.riderName || "Delivery Partner",
        80
      );
      if (!existingDistSnap.exists() && (order.paymentMethod === "Cash on Delivery" || order.paymentStatus === "paid")) {
        const idToken = await user.getIdToken();
        const res = await fetch("/api/payments/distribute", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            orderId: order.id,
            customerUid: order.userId,
            restaurantId: order.restaurantId,
            restaurantOwnerId: order.restaurantOwnerId || "platform_catalog",
            restaurantName: order.restaurantName,
            riderUid: riderUidToRelease,
            riderName: resolvedRiderName,
            subtotal: order.subtotal,
            discount: order.discount || 0,
            deliveryFee: order.deliveryFee || 0,
            taxes: order.taxes || 0,
            totalAmount: order.totalAmount,
            paymentMethod: order.paymentMethod,
            paymentId: order.paymentId || "",
            markDelivered: true
          })
        });
        const data = await res.json().catch(() => null);
        if ((res.ok || (res.status === 409 && data?.alreadyDistributed)) && data?.distribution && Array.isArray(data?.transactions)) {
          splitPayload = data;
        } else if (!res.ok) {
          console.warn("Delivery payment distribution warning:", data?.error || res.status);
        }
      }

      const orderRef = doc(db, "orders", order.id);
      const partnerRef = riderUidToRelease ? doc(db, "deliveryPartners", riderUidToRelease) : null;

      await runTransaction(db, async (tx) => {
        const ordSnap = await tx.get(orderRef);
        const partnerSnap = partnerRef ? await tx.get(partnerRef) : null;
        const distCheckSnap = await tx.get(distRef);
        if (!ordSnap.exists()) throw new Error("Order not found.");

        const deliverPatch = {
          status: "delivered",
          deliveredAt: serverTimestamp(),
          etaMinutes: 0,
          ...(splitPayload && !distCheckSnap.exists() ? {
            distributionId: order.id,
            distributionStatus: "distributed"
          } : {}),
          updatedAt: serverTimestamp()
        };
        if (isAdmin && !isExistingOrderSchemaValid(ordSnap.data())) {
          tx.set(orderRef, buildSanitizedOrderPayload(ordSnap.data(), deliverPatch, serverTimestamp()));
        } else {
          tx.update(orderRef, deliverPatch);
        }

        if (partnerSnap && partnerSnap.exists() && partnerSnap.data().activeOrderId === order.id) {
          tx.update(partnerRef, {
            activeOrderId: "",
            isAvailable: partnerSnap.data().isOnline === true,
            updatedAt: serverTimestamp()
          });
        }

        if (splitPayload && !distCheckSnap.exists()) {
          const { distribution, transactions } = splitPayload;
          tx.set(distRef, {
            ...distribution,
            ...(distribution.restaurantSettlementStatus === "settled" ? { restaurantSettledAt: serverTimestamp() } : {}),
            ...(distribution.deliverySettlementStatus === "settled" ? { deliverySettledAt: serverTimestamp() } : {}),
            ...(distribution.adminSettlementStatus === "settled" ? { adminSettledAt: serverTimestamp() } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          for (const tItem of transactions) {
            const { id: txId, ...txFields } = tItem;
            tx.set(doc(db, "paymentTransactions", txId), {
              ...txFields,
              ...(txFields.settlementStatus === "settled" ? { settledAt: serverTimestamp() } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          }
        }

        const logId = `log_${Date.now()}_del_${Math.random().toString(36).slice(2, 6)}`;
        tx.set(doc(db, "orders", order.id, "assignmentLogs", logId), {
          orderId: order.id,
          eventType: "delivered",
          riderUid: riderUidToRelease,
          riderName: resolvedRiderName,
          actorUid: user.uid,
          actorRole: isAdmin ? "admin" : "delivery_partner",
          note: "Order delivered and partner marked available",
          createdAt: serverTimestamp()
        });
      });

      void mirrorDispatchLogToMongo({
        orderId: order.id,
        eventType: "delivered",
        riderUid: riderUidToRelease,
        riderName: resolvedRiderName,
        actorRole: isAdmin ? "admin" : "delivery_partner",
        note: "Order delivered and partner marked available"
      });
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status: "delivered",
        riderUid: riderUidToRelease,
        etaMinutes: 0,
        updatedAt: new Date().toISOString()
      });
      void createAppNotification({
        recipientUid: order.userId,
        recipientRole: "customer",
        type: "delivery_completed",
        title: `Delivered · #${order.id.slice(-6).toUpperCase()}`,
        message: `Your order from ${order.restaurantName} was delivered. Enjoy your meal!`,
        orderId: order.id,
        restaurantId: order.restaurantId,
        actorUid: user.uid
      });
      showToast(`Order #${order.id.slice(-6).toUpperCase()} marked delivered!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleAdminUpdateOrderStatus = async (order, status, riderNameOrMeta = order.riderName, etaMinutesArg = order.etaMinutes) => {
    const metaObj = typeof riderNameOrMeta === "object" && riderNameOrMeta !== null ? riderNameOrMeta : null;
    const riderName = metaObj ? order.riderName : riderNameOrMeta;
    const etaMinutes = metaObj && typeof metaObj.etaMinutes === "number" ? metaObj.etaMinutes : etaMinutesArg;
    const prepTimeMins = metaObj && typeof metaObj.prepTimeMins === "number" ? clampNumber(metaObj.prepTimeMins, 5, 120) : null;
    const rejectionReason = metaObj && typeof metaObj.rejectionReason === "string" ? clampString(metaObj.rejectionReason, 240) : "";

    if (!isAdmin && (accountRole === "restaurant" || accountRole === "delivery_partner") && !isApprovedPartner) {
      showToast("Your partner account is awaiting Cravix Admin approval.");
      return;
    }
    const check = canRoleTransitionOrder({
      order,
      nextStatus: status,
      userUid: user?.uid,
      accountRole,
      isAdmin,
      ownedRestaurantIds
    });
    if (!check.allowed) {
      showToast(check.reason);
      return;
    }
    if (!isAdmin && accountRole === "delivery_partner") {
      if (status === "partner_reached") {
        await handlePartnerReachedRestaurant(order);
        return;
      }
      if (status === "picked_up") {
        await handleDeliveryAcceptPickup(order);
        return;
      }
      if (status === "out_for_delivery") {
        await handleDeliveryStartTrip(order);
        return;
      }
      if (status === "delivered") {
        await handleDeliveryMarkDelivered(order);
        return;
      }
    }
    const path = `orders/${order.id}`;
    try {
      const applyAdminOrderPatch = async (targetOrderId, patch) => {
        const ref = doc(db, "orders", targetOrderId);
        let snap = null;
        if (isAdmin) {
          snap = await getDoc(ref);
          if (snap.exists() && !isExistingOrderSchemaValid(snap.data())) {
            await setDoc(ref, buildSanitizedOrderPayload(snap.data(), patch, serverTimestamp()));
            return;
          }
        }
        try {
          await updateDoc(ref, patch);
        } catch (updateErr) {
          if (
            isAdmin &&
            updateErr?.code === "permission-denied" &&
            snap?.exists() &&
            !["delivered", "cancelled"].includes(snap.data().status)
          ) {
            await setDoc(ref, buildSanitizedOrderPayload(snap.data(), patch, serverTimestamp()));
            return;
          }
          throw updateErr;
        }
      };

      if (status === "cancelled") {
        await voidOrderDistributionIfPending(order.id, {
          status: "cancelled",
          etaMinutes: 0,
          ...(rejectionReason ? { rejectionReason } : {})
        });
        if (isAdmin && order.riderUid) {
          const riderRef = doc(db, "deliveryPartners", order.riderUid);
          const riderSnap = await getDoc(riderRef);
          if (riderSnap.exists() && riderSnap.data().activeOrderId === order.id) {
            await updateDoc(riderRef, {
              activeOrderId: "",
              isAvailable: riderSnap.data().isOnline === true,
              updatedAt: serverTimestamp()
            });
          }
        }
        void createAppNotification({
          recipientUid: order.userId,
          recipientRole: "customer",
          type: "order_cancelled",
          title: `Order Cancelled · #${order.id.slice(-6).toUpperCase()}`,
          message: rejectionReason || `${order.restaurantName} cancelled this order.`,
          orderId: order.id,
          restaurantId: order.restaurantId,
          actorUid: user?.uid || "system"
        });
      } else if (order.status === "placed" && (status === "confirmed" || status === "finding_partner")) {
        await applyAdminOrderPatch(order.id, {
          status: "confirmed",
          etaMinutes: clampNumber(etaMinutes || 22, 0, 180),
          ...(prepTimeMins ? { prepTimeMins } : {}),
          updatedAt: serverTimestamp()
        });
        const dispatchRes = await triggerAutoDispatchOffer(
          { ...order, status: "confirmed", ...(prepTimeMins ? { prepTimeMins } : {}) },
          [],
          {
            eventType: "auto_search_started",
            note: "Restaurant accepted order — scanning nearest online delivery partners"
          }
        );
        void createAppNotification({
          recipientUid: order.userId,
          recipientRole: "customer",
          type: "order_confirmed",
          title: `Order Accepted · #${order.id.slice(-6).toUpperCase()}`,
          message: `${order.restaurantName} confirmed your order (${prepTimeMins || 22} min prep). Finding delivery partner.`,
          orderId: order.id,
          restaurantId: order.restaurantId,
          actorUid: user?.uid || "system"
        });
        if (dispatchRes?.outcome === "offered") {
          showToast(`Order accepted! Dispatching nearest partner (${dispatchRes.candidate?.displayName || "Partner"}).`);
        } else {
          void createAppNotification({
            recipientRole: "admin",
            type: "dispatch_alert",
            title: `Manual Dispatch Needed · #${order.id.slice(-6).toUpperCase()}`,
            message: `No nearby online rider accepted for ${order.restaurantName}. Please assign manually.`,
            orderId: order.id,
            restaurantId: order.restaurantId,
            actorUid: user?.uid || "system"
          });
          showToast("Order accepted! Searching for nearby delivery partner — Admin notified.");
        }
        return;
      } else if (status === "finding_partner") {
        await triggerAutoDispatchOffer(order, [], {
          eventType: "auto_search_started",
          note: "Auto-dispatch scan started"
        });
        return;
      } else if (isAdmin && status === "delivered") {
        await handleDeliveryMarkDelivered(order);
        return;
      } else if (!isAdmin && accountRole === "restaurant") {
        await updateDoc(doc(db, "orders", order.id), {
          status,
          etaMinutes: clampNumber(etaMinutes, 0, 180),
          ...(prepTimeMins ? { prepTimeMins } : {}),
          updatedAt: serverTimestamp()
        });
      } else {
        await applyAdminOrderPatch(order.id, {
          status,
          riderName: clampString(order.riderName || riderName || "", 80),
          riderPhone: clampString(order.riderPhone || "", 20),
          etaMinutes: clampNumber(etaMinutes, 0, 180),
          updatedAt: serverTimestamp()
        });
      }
      if (status !== "cancelled") {
        void createAppNotification({
          recipientUid: order.userId,
          recipientRole: "customer",
          type: "order_status",
          title: `Order ${getOrderStatusMeta(status).label} · #${order.id.slice(-6).toUpperCase()}`,
          message: `Your order from ${order.restaurantName} is now ${getOrderStatusMeta(status).label}.`,
          orderId: order.id,
          restaurantId: order.restaurantId,
          actorUid: user?.uid || "system"
        });
      }
      void syncEventToMongo("order", {
        ...order,
        orderId: order.id,
        status,
        ...(rejectionReason ? { rejectionReason } : {}),
        ...(prepTimeMins ? { prepTimeMins } : {}),
        etaMinutes: clampNumber(etaMinutes, 0, 180),
        updatedAt: new Date().toISOString()
      });
      showToast(`Order #${order.id.slice(-6).toUpperCase()} updated to ${getOrderStatusMeta(status).label}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleAddAddress = async (payload) => {
    if (!user) return;
    const addrId = `addr_${Date.now()}`;
    const path = `users/${user.uid}/addresses/${addrId}`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        label: clampString(payload.label, 40),
        street: clampString(payload.street, 200),
        locality: clampString(payload.locality, 80),
        city: clampString(payload.city, 60),
        phone: clampString(payload.phone, 20),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      showToast(`${payload.label} address saved.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };
  const handleDeleteAddress = async (addressId) => {
    if (!user) return;
    const path = `users/${user.uid}/addresses/${addressId}`;
    try {
      await deleteDoc(doc(db, path));
      showToast("Address removed.");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };
  const handleCreateRestaurant = async (data) => {
    if (!isAdmin && !isApprovedPartner) {
      throw new Error("Your restaurant partner account must be approved by Cravix Admin first.");
    }
    const id = `rest_${sanitizeId(data.name)}_${Date.now().toString(36)}`;
    const path = `restaurants/${id}`;
    try {
      await setDoc(doc(db, path), {
        ...data,
        ...user && !isAdmin && accountRole === "restaurant" ? { ownerId: user.uid } : {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      void syncEventToMongo("restaurant", {
        ...data,
        id,
        restaurantId: id,
        ...user && !isAdmin && accountRole === "restaurant" ? { ownerId: user.uid } : {}
      });
      showToast(`${data.name} added to partner network.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };
  const ensureRestaurantPersisted = useCallback(
    async (restaurantId) => {
      const restRef = doc(db, "restaurants", restaurantId);
      const snap = await getDoc(restRef);
      if (snap.exists()) return;
      const candidate =
        restaurants.find((r) => r.id === restaurantId) ||
        SEED_CATALOG.find((b) => b.restaurant.id === restaurantId)?.restaurant;
      if (!candidate) {
        throw new Error("Restaurant record not found in MongoDB.");
      }
      await setDoc(
        restRef,
        buildSanitizedRestaurantPayload(candidate, {
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
    },
    [restaurants]
  );

  const handleUpdateRestaurant = async (restaurantId, data) => {
    const path = `restaurants/${restaurantId}`;
    const restRef = doc(db, path);
    try {
      const snap = await getDoc(restRef);
      const { commissionPct: rawCommissionPct, ...restPatch } = data || {};
      const firestoreUpdatePatch = {
        ...restPatch,
        ...(rawCommissionPct === null
          ? { commissionPct: deleteField() }
          : typeof rawCommissionPct === "number"
            ? { commissionPct: rawCommissionPct }
            : {}),
        updatedAt: serverTimestamp()
      };
      if (snap.exists()) {
        const curData = snap.data();
        if (isExistingRestaurantSchemaValid(curData)) {
          await updateDoc(restRef, firestoreUpdatePatch);
        } else {
          await setDoc(
            restRef,
            buildSanitizedRestaurantPayload(
              { ...curData, ...data },
              {
                createdAt: isFirestoreTimestampLike(curData.createdAt) ? curData.createdAt : serverTimestamp(),
                updatedAt: serverTimestamp()
              }
            )
          );
        }
      } else {
        const fallback = SEED_CATALOG.find((b) => b.restaurant.id === restaurantId)?.restaurant;
        if (!fallback) {
          await updateDoc(restRef, firestoreUpdatePatch);
        } else {
          await setDoc(
            restRef,
            buildSanitizedRestaurantPayload(
              { ...fallback, ...data },
              {
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              }
            )
          );
        }
      }
      void syncEventToMongo("restaurant", {
        ...data,
        id: restaurantId,
        restaurantId
      });
      showToast("Restaurant partner updated.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleDeleteRestaurant = async (restaurantId) => {
    const path = `restaurants/${restaurantId}`;
    try {
      await deleteDoc(doc(db, path));
      showToast("Restaurant partner removed.");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };
  const handleCreateMenuItem = async (restaurantId, data) => {
    const itemId = `item_${sanitizeId(data.name)}_${Date.now().toString(36)}`;
    const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
    try {
      await ensureRestaurantPersisted(restaurantId);
      await setDoc(doc(db, path), {
        ...data,
        restaurantId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      void syncEventToMongo("menuItem", {
        ...data,
        id: itemId,
        itemId,
        restaurantId
      });
      await loadMenuForRestaurant(restaurantId);
      showToast(`${data.name} added to menu.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };
  const handleUpdateMenuItem = async (restaurantId, itemId, data) => {
    const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
    const itemRef = doc(db, path);
    try {
      await ensureRestaurantPersisted(restaurantId);
      const snap = await getDoc(itemRef);
      if (snap.exists()) {
        await updateDoc(itemRef, {
          ...data,
          updatedAt: serverTimestamp()
        });
      } else {
        const seedItem = (SEED_MENU_BY_RESTAURANT_ID.get(restaurantId) || getSeedMenuForRestaurant(restaurantId, location.locality)).find((m) => m.id === itemId);
        if (!seedItem) {
          await updateDoc(itemRef, { ...data, updatedAt: serverTimestamp() });
        } else {
          const { id: _iId, ...itemFields } = seedItem;
          await setDoc(itemRef, {
            ...itemFields,
            ...data,
            restaurantId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
      }
      void syncEventToMongo("menuItem", {
        ...data,
        id: itemId,
        itemId,
        restaurantId
      });
      await loadMenuForRestaurant(restaurantId);
      showToast("Menu dish updated.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };
  const handleBulkLowerMenuPrices = async (restaurantId, discountPercent) => {
    const menuPath = `restaurants/${restaurantId}/menuItems`;
    try {
      await ensureRestaurantPersisted(restaurantId);
      const currentItems = menuMap[restaurantId] || SEED_MENU_BY_RESTAURANT_ID.get(restaurantId) || getSeedMenuForRestaurant(restaurantId, location.locality);
      if (currentItems.length === 0) return;
      const existingSnap = await getDocs(collection(db, menuPath));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);
      for (const item of currentItems) {
        const nextPrice = Math.max(19, Math.round(item.price * (1 - discountPercent / 100)));
        const itemRef = doc(db, menuPath, item.id);
        if (existingIds.has(item.id)) {
          batch.update(itemRef, {
            price: nextPrice,
            updatedAt: serverTimestamp()
          });
        } else {
          const { id: _iId, ...itemFields } = item;
          batch.set(itemRef, {
            ...itemFields,
            price: nextPrice,
            restaurantId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
      }
      await batch.commit();
      await loadMenuForRestaurant(restaurantId);
      showToast(`Lowered all dish prices by ${discountPercent}% for this kitchen.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, menuPath);
    }
  };
  const handleDeleteMenuItem = async (restaurantId, itemId) => {
    const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
    try {
      await deleteDoc(doc(db, path));
      deletedMenuIdsRef.current.add(itemId);
      await loadMenuForRestaurant(restaurantId);
      showToast("Dish deleted from menu.");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };
  const getMenuItemsForRestaurant = useCallback(
    (r) => {
      if (!r?.id) return [];
      return (
        menuMap[r.id] ||
        SEED_MENU_BY_RESTAURANT_ID.get(r.id) ||
        getSeedMenuForRestaurant(r.id, r.locality)
      );
    },
    [menuMap]
  );

  const {
    enrichedCatalog,
    zonePool,
    withinZoneRestaurants,
    outsideZoneMatches
  } = useMemo(() => {
    const q = searchQuery.trim();
    const userCoords = getLocalityCoords(location);
    const allEnriched = restaurants.map(
      (r) => enrichRestaurantWithRealDistance(r, userCoords)
    );
    const withinRadiusBase =
      location.locality === "All Localities"
        ? allEnriched.filter((r) => r.city === location.city)
        : allEnriched.filter((r) => r.distanceKm <= radiusKm);
    const localSupplement =
      location.locality === "All Localities"
        ? []
        : buildNearbyLocalityKitchens({
            city: location.city,
            locality: location.locality,
            lat: userCoords.lat,
            lng: userCoords.lng,
            existingNearby: withinRadiusBase,
            maxRadiusKm: radiusKm
          }).map((r) => enrichRestaurantWithRealDistance(r, userCoords));
    const zoneCombinedMap = /* @__PURE__ */ new Map();
    for (const r of [...withinRadiusBase, ...localSupplement]) {
      if (!zoneCombinedMap.has(r.id)) {
        zoneCombinedMap.set(r.id, r);
      }
    }
    const zonePoolList = Array.from(zoneCombinedMap.values());
    const fuzzyScoreMap = /* @__PURE__ */ new Map();

    const matchesFilters = (r) => {
      if (pureVegFilter && !r.isPureVeg) return false;
      if (topRatedFilter && r.rating < 4.5) return false;
      if (fastDeliveryFilter && r.deliveryTimeMins > 25) return false;
      const items = getMenuItemsForRestaurant(r);
      if (
        selectedCuisine !== "all" &&
        !r.cuisines.toLowerCase().includes(selectedCuisine.toLowerCase()) &&
        !r.featuredDish.toLowerCase().includes(selectedCuisine.toLowerCase()) &&
        !items.some((m) => m.category.toLowerCase() === selectedCuisine.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const fuzzy = matchRestaurantFuzzy(q, r, items);
        if (!fuzzy.matched) return false;
        fuzzyScoreMap.set(r.id, fuzzy.score);
      }
      return true;
    };

    const filteredInZone = zonePoolList.filter(matchesFilters);
    filteredInZone.sort((a, b) => {
      if (sortBy === "rating") return b.rating - a.rating || a.distanceKm - b.distanceKm;
      if (sortBy === "eta") return a.deliveryTimeMins - b.deliveryTimeMins || a.distanceKm - b.distanceKm;
      if (sortBy === "cost") return a.costForTwo - b.costForTwo || a.distanceKm - b.distanceKm;
      if (q && sortBy === "relevance") {
        const scoreDiff = (fuzzyScoreMap.get(b.id) || 0) - (fuzzyScoreMap.get(a.id) || 0);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return a.distanceKm - b.distanceKm;
    });

    const outOfZone =
      q && location.locality !== "All Localities"
        ? allEnriched
            .filter((r) => {
              if (r.distanceKm <= radiusKm) return false;
              const items = getMenuItemsForRestaurant(r);
              return matchRestaurantFuzzy(q, r, items).matched;
            })
            .sort((a, b) => a.distanceKm - b.distanceKm)
            .slice(0, 4)
        : [];

    return {
      enrichedCatalog: allEnriched,
      zonePool: zonePoolList,
      withinZoneRestaurants: filteredInZone,
      outsideZoneMatches: outOfZone
    };
  }, [
    restaurants,
    location,
    radiusKm,
    searchQuery,
    selectedCuisine,
    pureVegFilter,
    topRatedFilter,
    fastDeliveryFilter,
    sortBy,
    getMenuItemsForRestaurant
  ]);

  const handleOpenRestaurantFromSearch = useCallback((restaurant, dishHint = "") => {
    setActiveDishHint(dishHint || "");
    setActiveRestaurant(restaurant);
  }, []);

  const handleQuickAddFromSearch = (restaurant, item) => {
    handleAddToCart(restaurant, item);
    showToast(`Added ${item.name} from ${restaurant.name}`);
  };
  const activeOrderCount = orders.filter(
    (o) => !isOrderTerminal(o.status)
  ).length;
  const totalCartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const totalCartAmount = cart.reduce((sum, c) => sum + Number(c.unitPrice ?? c.item.price) * c.quantity, 0);
  const displayedChatMessages = user ? firestoreChatMessages : guestChatMessages;
  const handleSendChatMessage = async (messageText, mode) => {
    const trimmed = clampString(messageText, 2e3);
    if (!trimmed) return;
    setChatError(null);
    setChatSending(true);
    const historySnapshot = displayedChatMessages.slice(-12).map((m) => ({
      role: m.role,
      text: m.text
    }));
    const userMsgId = `msg_${Date.now()}_u_${Math.random().toString(36).slice(2, 6)}`;
    if (user && userProfile?.accountRole) {
      try {
        await setDoc(doc(db, `users/${user.uid}/chatMessages/${userMsgId}`), {
          userId: user.uid,
          role: "user",
          text: trimmed,
          modelUsed: "user",
          createdAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/chatMessages/${userMsgId}`);
      }
    } else {
      setGuestChatMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", text: trimmed, modelUsed: "user" }
      ]);
    }
    try {
      const coords = getLocalityCoords(location);
      const partnerSummary = restaurants.filter((r) => r.city === location.city).slice(0, 6).map((r) => `${r.name} (${r.locality}, ${r.cuisines}, ${r.rating}\u2605, \u20B9${r.costForTwo} for two)`).join("; ");
      const cartSummary = cart.length > 0 ? cart.map((c) => `${c.quantity}x ${c.item.name}${c.customizationSummary ? ` (${c.customizationSummary})` : ""} (\u20B9${Number(c.unitPrice ?? c.item.price)})`).join(", ") : "";
      const res = await fetch("/api/gemini/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          mode,
          history: historySnapshot,
          context: {
            city: location.city,
            locality: location.locality,
            latitude: coords.lat,
            longitude: coords.lng,
            pureVegOnly: pureVegFilter,
            cartSummary,
            partnerSummary
          }
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to get assistant response.");
      }
      const replyText = clampString(data.text || "I could not generate a response.", 6e3);
      const modelUsed = clampString(
        data.modelUsed || (mode === "fast" ? "gemini-3.1-flash-lite" : "gemini-4-hydrogen"),
        80
      );
      const cleanPlaces = Array.isArray(data.places) ? data.places.filter((p) => p && typeof p.title === "string" && typeof p.uri === "string").slice(0, 8).map((p) => ({
        title: clampString(p.title, 120),
        uri: clampString(p.uri, 500),
        ...p.reviewSnippets && p.reviewSnippets.length > 0 ? {
          reviewSnippets: p.reviewSnippets.slice(0, 2).map((s) => ({
            text: clampString(s.text, 280),
            ...s.author ? { author: clampString(s.author, 80) } : {}
          }))
        } : {}
      })) : [];
      const modelMsgId = `msg_${Date.now()}_m_${Math.random().toString(36).slice(2, 6)}`;
      if (user && userProfile?.accountRole) {
        await setDoc(doc(db, `users/${user.uid}/chatMessages/${modelMsgId}`), {
          userId: user.uid,
          role: "model",
          text: replyText,
          modelUsed,
          ...cleanPlaces.length > 0 ? { places: cleanPlaces } : {},
          createdAt: serverTimestamp()
        });
      } else {
        setGuestChatMessages((prev) => [
          ...prev,
          {
            id: modelMsgId,
            role: "model",
            text: replyText,
            modelUsed,
            places: cleanPlaces
          }
        ]);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      setChatError(err instanceof Error ? err.message : "Unable to reach Gemini assistant.");
    } finally {
      setChatSending(false);
    }
  };
  const handleClearChat = async () => {
    setChatError(null);
    if (user && firestoreChatMessages.length > 0) {
      try {
        const batch = writeBatch(db);
        for (const msg of firestoreChatMessages) {
          batch.delete(doc(db, `users/${user.uid}/chatMessages/${msg.id}`));
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/chatMessages`);
      }
    } else {
      setGuestChatMessages([]);
    }
  };
  const cityConfigMeta = CITIES_CONFIG.find((c) => c.city === location.city);
  const cityTagline = cityConfigMeta?.tagline || "Fresh Kitchens Delivered Fast";
  const cityState = cityConfigMeta?.state || "India";
  const showRestaurantPortal =
    routePath === "/restaurant/login" ||
    Boolean(user && userProfile?.mustChangePassword === true && !isAdmin);
  if (showRestaurantPortal) {
    return <>
        <RestaurantLoginPage
      user={user}
      userProfile={userProfile}
      accountRole={accountRole}
      isAdmin={isAdmin}
      partnerApprovalStatus={partnerApprovalStatus}
      authSuspendedMessage={authSuspendedMessage}
      onClearSuspensionMessage={() => setAuthSuspendedMessage("")}
      onNavigateHome={() => {
        navigateToPath("/");
        setShowLanding(!user);
      }}
      onSuccessRedirectDashboard={() => {
        navigateToPath("/");
        setShowLanding(false);
        setCurrentView(resolveRoleHomeView(accountRole, isAdmin));
      }}
    />
        {toast && <div
      role="status"
      className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-semibold shadow-lg"
    >
            {toast}
          </div>}
      </>;
  }
  if (showLanding || !user || needsRegistration) {
    return <>
        {quotaExceeded && <div className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{" "}
              <a
      href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
      target="_blank"
      rel="noopener noreferrer"
      className="underline font-semibold text-amber-950 dark:text-amber-200 hover:text-amber-800"
    >
                maps developer site
              </a>{" "}
              for instructions to update your account.
            </span>
          </div>}
        <LandingPage
      user={user}
      needsRegistration={needsRegistration}
      theme={theme}
      onToggleTheme={toggleTheme}
      onEmailLogin={handleEmailLogin}
      onGoogleLogin={handleGoogleSignIn}
      onRegister={handleRegister}
      onSignOut={handleSignOut}
      authBusy={authBusy}
      authError={authError}
      authProviderNeedsSetup={authProviderNeedsSetup}
      onClearAuthError={() => {
        setAuthError(null);
        setAuthProviderNeedsSetup(false);
      }}
      defaultLocation={location}
      restaurants={restaurants}
    />
        {toast && <div
      role="status"
      className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-semibold shadow-lg"
    >
            {toast}
          </div>}
      </>;
  }
  return <div className="min-h-screen flex flex-col md:flex-row bg-[#FAFAFA] dark:bg-[#0F1115] text-[#1C1C1C] dark:text-neutral-100 transition-colors">
      <Sidebar
    currentView={currentView}
    onNavigate={setCurrentView}
    user={user}
    accountRole={accountRole}
    isAdmin={isAdmin}
    isApprovedPartner={isApprovedPartner}
    activeOrderCount={activeOrderCount}
    notifications={notifications}
    onSelectNotificationOrder={(orderId) => {
      setFocusedOrderId(orderId);
      setCurrentView(isAdmin ? "admin" : accountRole === "delivery_partner" ? "delivery" : "orders");
    }}
    theme={theme}
    onToggleTheme={toggleTheme}
    onSignIn={() => setShowLanding(true)}
    onSignOut={handleSignOut}
  />

      <div className="flex-1 min-w-0 flex flex-col">
      {quotaExceeded && <div className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{" "}
            <a
    href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
    target="_blank"
    rel="noopener noreferrer"
    className="underline font-semibold text-amber-950 dark:text-amber-200 hover:text-amber-800"
  >
              maps developer site
            </a>{" "}
            for instructions to update your account.
          </span>
        </div>}

      <main className="flex-1">
        {currentView !== "discover" && !isAdmin && accountRole === "customer" && (
          <div className="bg-white dark:bg-[#14161B] border-b border-neutral-200/80 dark:border-neutral-800">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => setLocationModalOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#17191E] hover:border-neutral-300 dark:hover:border-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 shrink-0 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-brand shrink-0" />
                <span className="truncate max-w-[160px]">{location.locality}</span>
                <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              </button>

              <GlobalSearchBar
                variant="toolbar"
                value={searchQuery}
                onChange={setSearchQuery}
                restaurants={enrichedCatalog}
                localZoneRestaurants={zonePool}
                getMenuItemsForRestaurant={getMenuItemsForRestaurant}
                location={location}
                radiusKm={radiusKm}
                pureVegFilter={pureVegFilter}
                onSelectRestaurant={handleOpenRestaurantFromSearch}
                onQuickAddDish={handleQuickAddFromSearch}
                onSubmitSearch={() => setCurrentView("discover")}
                onOpenAssistant={() => setAssistantOpen(true)}
              />

              {totalCartCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Bag ({totalCartCount})
                </button>
              )}
            </div>
          </div>
        )}

        {currentView === "discover" && <div>
            {
    /* SECTION 1: Storefront Hero with Cravix Location + Search Bar */
  }
            <section className="relative bg-[#141414]">
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <FoodImage
    src={FOOD_IMAGES.heroFeast}
    alt="Signature Indian and global dining spread"
    className="w-full h-full object-cover opacity-55"
  />
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/65 to-black/35" />
              </div>

              <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
                <div className="max-w-3xl space-y-5">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-white/80 tracking-wide">
                      {location.city}, {cityState} · {cityTagline}
                    </p>
                    <h1
    className="font-display text-3xl sm:text-5xl font-extrabold text-white leading-[1.1] tracking-tight"
    style={{ textWrap: "balance" }}
  >
                      Discover the best food &amp; drinks in {location.locality}
                    </h1>
                  </div>

                  {
    /* Unified Cravix Location + Global Fuzzy Search Bar */
  }
                  <div className="bg-white dark:bg-[#17191E] border border-transparent dark:border-neutral-800 rounded-2xl p-2 shadow-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-0 relative z-20">
                    <button
    type="button"
    onClick={() => setLocationModalOpen(true)}
    className="flex items-center justify-between gap-3 px-3.5 py-2.5 sm:w-64 sm:border-r sm:border-neutral-200 dark:sm:border-neutral-800 text-left hover:bg-neutral-50 dark:hover:bg-[#1F2229] rounded-xl sm:rounded-r-none transition-colors cursor-pointer shrink-0"
  >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MapPin className="w-5 h-5 text-brand shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                            {location.locality}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                            {location.city}, {cityState}
                          </div>
                        </div>
                      </div>
                      <ChevronDown className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
                    </button>

                    <GlobalSearchBar
                      variant="hero"
                      value={searchQuery}
                      onChange={setSearchQuery}
                      restaurants={enrichedCatalog}
                      localZoneRestaurants={zonePool}
                      getMenuItemsForRestaurant={getMenuItemsForRestaurant}
                      location={location}
                      radiusKm={radiusKm}
                      pureVegFilter={pureVegFilter}
                      onSelectRestaurant={handleOpenRestaurantFromSearch}
                      onQuickAddDish={handleQuickAddFromSearch}
                      onSubmitSearch={() => {}}
                      onOpenAssistant={() => setAssistantOpen(true)}
                    />
                  </div>
                </div>
              </div>
            </section>

            {
    /* SECTION 2: Inspiration for your order (Food Photography Strip) */
  }
            <section className="bg-white dark:bg-[#14161B] border-b border-neutral-200/80 dark:border-neutral-800 transition-colors">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                    Inspiration for your next order
                  </h2>
                  {selectedCuisine !== "all" && <button
    type="button"
    onClick={() => setSelectedCuisine("all")}
    className="text-xs font-semibold text-brand hover:underline cursor-pointer"
  >
                      Show all cuisines
                    </button>}
                </div>

                <div className="flex items-start gap-5 overflow-x-auto no-scrollbar pb-2">
                  {CUISINE_CATEGORIES.map((cat) => {
    const active = selectedCuisine === cat.id;
    return <button
      key={cat.id}
      type="button"
      onClick={() => setSelectedCuisine((prev) => prev === cat.id ? "all" : cat.id)}
      className="group flex flex-col items-center gap-2 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
    >
                        <div
      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 transition-all ${active ? "border-brand ring-4 ring-brand/20" : "border-neutral-200 dark:border-neutral-700 group-hover:border-neutral-300 dark:group-hover:border-neutral-600"}`}
    >
                          <FoodImage
      src={cat.imageUrl}
      alt={cat.label}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
                        </div>
                        <span
      className={`text-xs font-semibold whitespace-nowrap ${active ? "text-brand" : "text-[#1C1C1C] dark:text-neutral-200"}`}
    >
                          {cat.label}
                        </span>
                      </button>;
  })}
                </div>
              </div>
            </section>

            {
    /* SECTION 3: Restaurants Grid for Selected Location */
  }
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 dark:text-neutral-400 mr-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Filters
                  </span>
                  <button
    type="button"
    onClick={() => setPureVegFilter((v) => !v)}
    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${pureVegFilter ? "border-[#24963F] bg-[#24963F]/10 text-[#24963F]" : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                    Pure Veg
                  </button>
                  <button
    type="button"
    onClick={() => setTopRatedFilter((v) => !v)}
    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${topRatedFilter ? "border-[#1C1C1C] dark:border-neutral-100 bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]" : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                    Rating 4.5+
                  </button>
                  <button
    type="button"
    onClick={() => setFastDeliveryFilter((v) => !v)}
    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${fastDeliveryFilter ? "border-[#1C1C1C] dark:border-neutral-100 bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]" : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                    Under 25 mins
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">

                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#17191E] rounded-xl border border-neutral-200/80 dark:border-neutral-800">
                    <button
    type="button"
    onClick={() => setDiscoverMode("grid")}
    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${discoverMode === "grid" ? "bg-white dark:bg-[#252830] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Grid
                    </button>
                    <button
    type="button"
    onClick={() => setDiscoverMode("map")}
    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${discoverMode === "map" ? "bg-white dark:bg-[#252830] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
                      <MapIcon className="w-3.5 h-3.5" />
                      Map
                    </button>
                  </div>

                  <select
    aria-label="Sort restaurants"
    value={sortBy}
    onChange={(e) => setSortBy(
      e.target.value
    )}
    className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100"
  >
                    <option value="relevance">Sort: Nearest First</option>
                    <option value="distance">Distance: Closest</option>
                    <option value="rating">Rating: High to Low</option>
                    <option value="eta">Delivery Time: Fastest</option>
                    <option value="cost">Cost: Low to High</option>
                  </select>

                  <button
    type="button"
    onClick={() => setAssistantOpen(true)}
    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Dining AI
                  </button>

                  <button
    type="button"
    onClick={() => setCartOpen(true)}
    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-brand dark:hover:border-brand text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap shrink-0 cursor-pointer"
  >
                    <ShoppingBag className="w-4 h-4 text-brand" />
                    <span className="tabular-nums">
                      Bag {totalCartCount > 0 ? `(${totalCartCount})` : ""}
                    </span>
                  </button>
                </div>
              </div>

              {discoverMode === "map" ? <DiscoveryMapView
    location={location}
    restaurants={withinZoneRestaurants}
    maxRadiusKm={radiusKm}
    onChangeRadiusKm={setRadiusKm}
    onChangeLocation={handleSelectLocation}
    onSelectRestaurant={setActiveRestaurant}
    mapsEnabled={mapsEnabled}
    quotaExceeded={quotaExceeded}
  /> : <div className="space-y-6">
                  {outsideZoneMatches.length > 0 && <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                      <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                        Some matching restaurants are outside your {radiusKm} km delivery zone around {location.locality}:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {outsideZoneMatches.map((far) => <button
    key={far.id}
    type="button"
    onClick={() => {
      const farCoords = getLocalityCoords({
        city: far.city,
        locality: far.locality
      });
      handleSelectLocation({
        city: far.city,
        locality: far.locality,
        lat: farCoords.lat,
        lng: farCoords.lng
      });
      setSearchQuery("");
    }}
    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#17191E] border border-amber-300 dark:border-amber-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 hover:border-brand cursor-pointer"
  >
                            {far.name} ({far.locality} · {far.distanceKm.toFixed(1)} km away) → Switch here
                          </button>)}
                      </div>
                    </div>}

                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <div>
                        <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                          {location.locality === "All Localities" ? `Delivery Restaurants in ${location.city}` : `Nearby Restaurants in ${location.locality} (within ${radiusKm} km)`}
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {location.locality === "All Localities" ? `Showing kitchens across ${location.city} sorted by real distance from hub center` : `Only kitchens strictly within ${radiusKm} km of your pin in ${location.locality}, ${location.city} \xB7 Distant towns excluded`}
                        </p>
                      </div>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                        {withinZoneRestaurants.length} nearby kitchen(s)
                      </span>
                    </div>

                    {withinZoneRestaurants.length === 0 ? <div className="p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-3">
                        <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                          No restaurants matched your current filters within {radiusKm} km of {location.locality}.
                        </p>
                        <div className="flex flex-wrap justify-center gap-2">
                          <button
    type="button"
    onClick={() => {
      setPureVegFilter(false);
      setTopRatedFilter(false);
      setFastDeliveryFilter(false);
      setSelectedCuisine("all");
      setSearchQuery("");
    }}
    className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
  >
                            Reset Filters
                          </button>
                          {radiusKm === 5 && <button
    type="button"
    onClick={() => setRadiusKm(10)}
    className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-dark cursor-pointer"
  >
                              Expand Delivery Radius to 10 km
                            </button>}
                        </div>
                      </div> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {withinZoneRestaurants.map((rest) => <RestaurantCard
    key={rest.id}
    restaurant={rest}
    onSelect={setActiveRestaurant}
  />)}
                      </div>}
                  </div>
                </div>}
            </section>
          </div>}

        {currentView === "orders" && <LiveOrderTracker
    user={user}
    accountRole={isAdmin ? "admin" : isApprovedPartner ? accountRole : "customer"}
    isAdmin={isAdmin}
    ownedRestaurantIds={ownedRestaurantIds}
    orders={orders}
    deliveryPartners={deliveryPartners}
    loading={ordersLoading}
    mapsEnabled={mapsEnabled}
    quotaExceeded={quotaExceeded}
    focusedOrderId={focusedOrderId}
    onSignIn={() => setShowLanding(true)}
    onCancelOrder={handleCancelOrder}
    onAdminAdvanceOrder={handleAdminUpdateOrderStatus}
    onRateOrder={handleRateOrder}
    onBrowseRestaurants={() => setCurrentView("discover")}
  />}

        {currentView === "delivery" && <DeliveryPartnerDashboard
    user={user}
    profile={userProfile}
    partnerApprovalStatus={partnerApprovalStatus}
    isAdmin={isAdmin}
    location={location}
    partnerPresence={myPartnerPresence}
    gpsStatus={gpsStatus}
    orders={orders}
    distributions={paymentDistributions}
    transactions={paymentTransactions}
    payoutsLoading={payoutsLoading}
    commissionConfig={commissionConfig}
    tickets={supportTickets}
    loading={ordersLoading}
    onToggleOnline={handleToggleDeliveryOnline}
    onRefreshGps={handleRefreshDeliveryGps}
    onAcceptOffer={handlePartnerAcceptOffer}
    onClaimOrder={handlePartnerClaimOpenOrder}
    onRejectOffer={handlePartnerRejectOffer}
    onMarkReachedRestaurant={handlePartnerReachedRestaurant}
    onAcceptPickup={handleDeliveryAcceptPickup}
    onStartDelivery={handleDeliveryStartTrip}
    onMarkDelivered={handleDeliveryMarkDelivered}
    onUpdatePartnerProfile={handleUpdatePartnerProfile}
    onBrowseDiscover={() => setCurrentView("discover")}
    onSignOut={handleSignOut}
  />}

        {currentView === "addresses" && !(isAdmin || accountRole === "admin") && <AddressesView
    user={user}
    addresses={addresses}
    currentLocation={location}
    onSignIn={() => setShowLanding(true)}
    onAddAddress={handleAddAddress}
    onDeleteAddress={handleDeleteAddress}
    onDeliverHere={(loc) => {
      handleSelectLocation(loc);
      setCurrentView("discover");
    }}
  />}

        {currentView === "profile" && <UserProfileView
    user={user}
    userProfile={userProfile}
    accountRole={accountRole}
    isAdmin={isAdmin}
    partnerApprovalStatus={partnerApprovalStatus}
    location={location}
    orders={orders}
    ordersLoading={ordersLoading}
    addressesCount={addresses.length}
    restaurants={restaurants}
    tickets={supportTickets}
    onSignIn={() => setShowLanding(true)}
    onSignOut={handleSignOut}
    onNavigate={setCurrentView}
    onTrackOrder={(orderId) => {
      setFocusedOrderId(orderId);
      setCurrentView("orders");
    }}
    onReorder={handleReorder}
    onRateOrder={handleRateOrder}
  />}

        {currentView === "admin" && <AdminDashboard
    user={user}
    userProfile={userProfile}
    accountRole={accountRole}
    isAdmin={isAdmin}
    partnerApprovalStatus={partnerApprovalStatus}
    partnerUsers={partnerUsers}
    partnerUsersLoading={partnerUsersLoading}
    restaurants={restaurants}
    menuMap={menuMap}
    orders={orders}
    deliveryPartners={deliveryPartners}
    mapsEnabled={mapsEnabled}
    quotaExceeded={quotaExceeded}
    coupons={coupons}
    distributions={paymentDistributions}
    transactions={paymentTransactions}
    payoutsLoading={payoutsLoading}
    commissionConfig={commissionConfig}
    accountActivityLogs={accountActivityLogs}
    supportTickets={supportTickets}
    isFirestoreSeeded={isFirestoreSeeded && !needsCatalogSync}
    onSignIn={() => setShowLanding(true)}
    onSignOut={handleSignOut}
    onBrowseDiscover={() => setCurrentView("discover")}
    onReviewPartner={handleAdminReviewPartner}
    onAssignRestaurantOwner={handleAssignRestaurantOwner}
    onAdminAssignPartner={handleAdminAssignPartner}
    onAdminAutoDispatchOrder={(ord) => triggerAutoDispatchOffer(ord, [], {
      eventType: "auto_search_started",
      note: "Admin triggered automatic nearest-partner dispatch"
    })}
    onSeedDeliveryFleet={() => seedDeliveryFleetToFirestore(false)}
    onSeedCatalog={seedCatalogToFirestore}
    onCreateRestaurant={handleCreateRestaurant}
    onUpdateRestaurant={handleUpdateRestaurant}
    onDeleteRestaurant={handleDeleteRestaurant}
    onCreateMenuItem={handleCreateMenuItem}
    onUpdateMenuItem={handleUpdateMenuItem}
    onBulkLowerMenuPrices={handleBulkLowerMenuPrices}
    onDeleteMenuItem={handleDeleteMenuItem}
    onUpdateOrderStatus={handleAdminUpdateOrderStatus}
    onLoadMenuForRestaurant={loadMenuForRestaurant}
    onSaveCommissionConfig={handleSaveCommissionConfig}
    onUpdateSettlement={handleUpdateTransactionSettlement}
    onBatchSettle={handleBatchSettleTransactions}
    onDistributeOrder={handleDistributeEligibleOrder}
    onCreateCoupon={handleCreateCoupon}
    onToggleCouponActive={handleToggleCouponActive}
    onDeleteCoupon={handleDeleteCoupon}
    onSeedDefaultCoupons={() => seedDefaultCoupons(false)}
  />}
      </main>

      {
    /* Clean Editorial Footer */
  }
      <footer className="bg-white dark:bg-[#17191E] border-t border-neutral-200 dark:border-neutral-800 mt-12 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="font-display text-xl font-extrabold italic text-brand">
              cravix
            </span>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              All-India food discovery across all 28 states &amp; 8 UTs, live delivery tracking, and partner kitchen operations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
            <button
    type="button"
    onClick={() => setCurrentView("discover")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
              Discover
            </button>
            <button
    type="button"
    onClick={() => setCurrentView("orders")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
              Live Orders
            </button>
            {accountRole === "delivery_partner" && <button
    type="button"
    onClick={() => setCurrentView("delivery")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
                {isApprovedPartner ? "Delivery Desk" : "Approval Status"}
              </button>}
            {!(isAdmin || accountRole === "admin") && <button
    type="button"
    onClick={() => setCurrentView("addresses")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
              Saved Places
            </button>}
            <button
    type="button"
    onClick={() => setCurrentView("profile")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
              Profile
            </button>
            {(isAdmin || accountRole === "restaurant") && <button
    type="button"
    onClick={() => setCurrentView("admin")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
                {isAdmin ? "Admin Console" : isApprovedPartner ? "Kitchen Hub" : "Approval Status"}
              </button>}
          </div>
        </div>
      </footer>
      </div>

      {
    /* Floating Bottom Cart Bar */
  }
      {currentView === "discover" && totalCartCount > 0 && !activeRestaurant && !cartOpen && <div className="fixed bottom-4 left-4 right-4 sm:left-1/2 sm:-translate-x-1/2 md:left-[calc(50%+7.5rem)] lg:left-[calc(50%+8rem)] sm:max-w-lg z-30">
          <div className="bg-brand text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white/85 truncate">
                {cartRestaurant?.name}
              </div>
              <div className="text-sm font-bold tabular-nums">
                {totalCartCount} {totalCartCount === 1 ? "item" : "items"} ·{" "}
                {formatCurrency(totalCartAmount)}
              </div>
            </div>
            <button
    type="button"
    onClick={() => setCartOpen(true)}
    className="px-4 py-2 rounded-xl bg-white text-brand text-xs font-bold hover:bg-neutral-100 whitespace-nowrap shrink-0 cursor-pointer"
  >
              View Bag
            </button>
          </div>
        </div>}

      {
    /* Real-time Order Status Change Notification Stack */
  }
      <OrderStatusNotificationBanner
    notifications={statusNotifications}
    onTrackOrder={handleTrackFromNotification}
    onDismiss={dismissStatusNotification}
    onDismissAll={dismissAllStatusNotifications}
  />

      {
    /* Toast Feedback */
  }
      {toast && statusNotifications.length === 0 && <div
    role="status"
    className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-semibold shadow-lg"
  >
          {toast}
        </div>}

      {
    /* Modals & Drawers */
  }
      <LocationModal
    isOpen={locationModalOpen}
    onClose={() => setLocationModalOpen(false)}
    currentLocation={location}
    onSelectLocation={handleSelectLocation}
    savedAddresses={addresses}
    mapsEnabled={mapsEnabled}
    maxRadiusKm={radiusKm}
  />

      <RestaurantMenuModal
    restaurant={activeRestaurant}
    menuItems={activeRestaurant ? menuMap[activeRestaurant.id] || getSeedMenuForRestaurant(activeRestaurant.id, activeRestaurant.locality) : []}
    loadingMenu={loadingMenu}
    initialDishQuery={activeDishHint}
    cart={cart}
    cartRestaurantId={cartRestaurant?.id || null}
    user={user}
    reviews={activeRestaurant ? reviewsMap[activeRestaurant.id] || [] : []}
    loadingReviews={loadingReviews}
    onClose={() => {
      setActiveRestaurant(null);
      setActiveDishHint("");
    }}
    onAddToCart={handleAddToCart}
    onUpdateQuantity={handleUpdateCartQuantity}
    onOpenCart={() => setCartOpen(true)}
    onSignIn={() => setShowLanding(true)}
    onSubmitReview={handleSubmitRestaurantReview}
    onDeleteReview={handleDeleteRestaurantReview}
  />

      <CartDrawer
    isOpen={cartOpen}
    onClose={() => setCartOpen(false)}
    cart={cart}
    restaurant={cartRestaurant}
    location={location}
    user={user}
    savedAddresses={addresses}
    coupons={coupons}
    onUpdateQuantity={handleUpdateCartQuantity}
    onUpdateCustomizations={handleUpdateCartCustomizations}
    onClearCart={handleClearCart}
    onSignIn={() => setShowLanding(true)}
    onPlaceOrder={handlePlaceOrder}
  />

      <DiningAssistantDrawer
    isOpen={assistantOpen}
    onClose={() => setAssistantOpen(false)}
    user={user}
    location={location}
    messages={displayedChatMessages}
    sending={chatSending}
    error={chatError}
    onSendMessage={handleSendChatMessage}
    onClearChat={handleClearChat}
    onSignIn={() => setShowLanding(true)}
  />

      <OrderSuccessModal
    order={orderSuccessInfo}
    onClose={() => setOrderSuccessInfo(null)}
    onTrackOrder={(orderId) => {
      setFocusedOrderId(orderId);
      setCurrentView("orders");
      setOrderSuccessInfo(null);
    }}
    onBrowseRestaurants={() => {
      setCurrentView("discover");
      setOrderSuccessInfo(null);
    }}
  />
    </div>;
}
function App() {
  const [mapsApiKey, setMapsApiKey] = useState(
    () => import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ""
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", handleQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", handleQuota);
  }, []);
  useEffect(() => {
    if (mapsApiKey) return;
    const controller = new AbortController();
    fetch("/api/config/maps", { signal: controller.signal }).then((res) => res.ok ? res.json() : { apiKey: "" }).then((data) => {
      if (!controller.signal.aborted && data.apiKey) {
        setMapsApiKey(data.apiKey);
      }
    }).catch(() => {
    });
    return () => controller.abort();
  }, [mapsApiKey]);
  const content = <ErrorBoundary>
      <CravixApp mapsEnabled={Boolean(mapsApiKey)} quotaExceeded={quotaExceeded} />
    </ErrorBoundary>;
  if (!mapsApiKey) {
    return content;
  }
  return <APIProvider
    apiKey={mapsApiKey}
    libraries={["places", "marker", "routes"]}
    language="en"
    region="IN"
  >
      {content}
    </APIProvider>;
}
export {
  CravixApp,
  App as default
};
