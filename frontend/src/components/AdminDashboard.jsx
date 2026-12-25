import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ClipboardList,
  Edit3,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  UserCheck,
  Utensils
} from "lucide-react";
import { CITIES_CONFIG, FOOD_IMAGES, IMAGE_GALLERY_OPTIONS } from "../data/seedCatalog";
import { getRestaurantCoords } from "../utils/coordinates";
import { formatCouponBenefit, normalizeCouponCode } from "../utils/couponHelpers";
import { normalizeCustomizationGroups } from "../utils/customizationHelpers";
import {
  formatDistanceKm,
  isSeededFleetPartnerId,
  rankEligiblePartners,
  resolveOrderPickupAndDropCoords
} from "../utils/dispatchHelpers";
import {
  getAuthorizedNextTransitions,
  getOrderStatusMeta,
  getOrderStepIndex,
  isOrderTerminal,
  ORDER_STATUS_ORDER,
  ORDER_WORKFLOW_STEPS
} from "../utils/orderStatus";
import { formatExactCurrency } from "../utils/paymentSplit";
import {
  extractReadableError,
  formatCurrency,
  validateMenuItemInput,
  validateRestaurantInput
} from "../utils/validation";
import { AdminDispatchTab } from "./AdminDispatchTab";
import { AdminOverviewTab } from "./AdminOverviewTab";
import { AssignmentLogsList } from "./AssignmentLogsDrawer";
import { CustomizationGroupBuilder } from "./CustomizationGroupBuilder";
import { EarningsSettlementTab } from "./EarningsSettlementTab";
import { FoodImage } from "./FoodImage";
import { PartnerApprovalGate } from "./PartnerApprovalGate";
import { PartnerApprovalsTab } from "./PartnerApprovalsTab";
import { RestaurantDashboard } from "./RestaurantDashboard";
import { RestaurantMigrationTab } from "./RestaurantMigrationTab";
import { SupportTicketsPanel } from "./SupportTicketsPanel";
import { VegBadge } from "./VegBadge";

const ADMIN_TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "orders", label: "Live Orders", icon: ClipboardList },
  { id: "dispatch", label: "Dispatch & Fleet", icon: Radar },
  { id: "approvals", label: "Approvals", icon: UserCheck },
  { id: "restaurants", label: "Restaurants", icon: Store },
  { id: "migration", label: "Account Migration", icon: KeyRound },
  { id: "menus", label: "Menus", icon: Utensils },
  { id: "payouts", label: "Payouts & Splits", icon: IndianRupee },
  { id: "coupons", label: "Coupons", icon: Tag },
  { id: "support", label: "Support", icon: LifeBuoy }
];

const AdminDashboard = ({
  user,
  userProfile = null,
  accountRole,
  isAdmin,
  partnerApprovalStatus = "not_required",
  partnerUsers = [],
  partnerUsersLoading = false,
  restaurants = [],
  menuMap = {},
  orders = [],
  deliveryPartners = [],
  mapsEnabled = false,
  quotaExceeded = false,
  coupons = [],
  distributions = [],
  transactions = [],
  payoutsLoading = false,
  commissionConfig,
  accountActivityLogs = [],
  supportTickets = [],
  isFirestoreSeeded,
  onSignIn,
  onSignOut,
  onBrowseDiscover,
  onReviewPartner,
  onAssignRestaurantOwner,
  onAdminAssignPartner,
  onAdminAutoDispatchOrder,
  onSeedDeliveryFleet,
  onSeedCatalog,
  onCreateRestaurant,
  onUpdateRestaurant,
  onDeleteRestaurant,
  onCreateMenuItem,
  onUpdateMenuItem,
  onBulkLowerMenuPrices,
  onDeleteMenuItem,
  onUpdateOrderStatus,
  onLoadMenuForRestaurant,
  onSaveCommissionConfig,
  onUpdateSettlement,
  onBatchSettle,
  onDistributeOrder,
  onCreateCoupon,
  onToggleCouponActive,
  onDeleteCoupon,
  onSeedDefaultCoupons
}) => {
  const [activeTab, setActiveTab] = useState("overview");
  const [focusedDispatchOrderId, setFocusedDispatchOrderId] = useState(null);
  const [expandedLogsOrderId, setExpandedLogsOrderId] = useState(null);
  const [adminActionError, setAdminActionError] = useState(null);

  // Restaurants filtering & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [cityFilter, setCityFilter] = useState("All");
  const [restPage, setRestPage] = useState(1);

  // Menus filtering
  const [menuCityFilter, setMenuCityFilter] = useState("All");
  const [selectedRestId, setSelectedRestId] = useState(restaurants[0]?.id || "");

  // Orders filtering & pagination
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderRestFilter, setOrderRestFilter] = useState("all");
  const [orderRiderFilter, setOrderRiderFilter] = useState("all");
  const [orderPage, setOrderPage] = useState(1);
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [inlinePartnerByOrderId, setInlinePartnerByOrderId] = useState({});

  const [seeding, setSeeding] = useState(false);
  const [loweringPrices, setLoweringPrices] = useState(false);

  // Restaurant Form State
  const [showRestForm, setShowRestForm] = useState(false);
  const [editingRestId, setEditingRestId] = useState(null);
  const [restName, setRestName] = useState("");
  const [restCity, setRestCity] = useState(CITIES_CONFIG[0].city);
  const [restLocality, setRestLocality] = useState(CITIES_CONFIG[0].localities[0].name);
  const [restCuisines, setRestCuisines] = useState("");
  const [restFeaturedDish, setRestFeaturedDish] = useState("");
  const [restDeliveryTime, setRestDeliveryTime] = useState(25);
  const [restCostForTwo, setRestCostForTwo] = useState(260);
  const [restOffer, setRestOffer] = useState("40% OFF up to ₹80");
  const [restImage, setRestImage] = useState(FOOD_IMAGES.biryani);
  const [restPureVeg, setRestPureVeg] = useState(false);
  const [restOpen, setRestOpen] = useState(true);
  const [restEmail, setRestEmail] = useState("");
  const [restPhone, setRestPhone] = useState("");
  const [restCommissionPct, setRestCommissionPct] = useState("");
  const [restError, setRestError] = useState(null);
  const [savingRest, setSavingRest] = useState(false);

  // Menu Item Form State
  const [showMenuForm, setShowMenuForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [dishName, setDishName] = useState("");
  const [dishCategory, setDishCategory] = useState("Main Course");
  const [dishDesc, setDishDesc] = useState("");
  const [dishPrice, setDishPrice] = useState(129);
  const [dishVeg, setDishVeg] = useState(true);
  const [dishBestseller, setDishBestseller] = useState(false);
  const [dishAvailable, setDishAvailable] = useState(true);
  const [dishImage, setDishImage] = useState(FOOD_IMAGES.paneerTikka);
  const [dishCustomizationGroups, setDishCustomizationGroups] = useState([]);
  const [menuError, setMenuError] = useState(null);
  const [savingMenu, setSavingMenu] = useState(false);

  // Coupon Form State
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [couponDesc, setCouponDesc] = useState("");
  const [couponType, setCouponType] = useState("percentage");
  const [couponValue, setCouponValue] = useState(20);
  const [couponMaxDiscount, setCouponMaxDiscount] = useState(120);
  const [couponMinOrder, setCouponMinOrder] = useState(299);
  const [couponUsageLimit, setCouponUsageLimit] = useState(250);
  const [couponValidUntil, setCouponValidUntil] = useState("2028-12-31");
  const [couponError, setCouponError] = useState(null);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [seedingCoupons, setSeedingCoupons] = useState(false);

  const isRestaurantOnly = accountRole === "restaurant" && !isAdmin;
  const isApprovedRestaurant = isAdmin || (accountRole === "restaurant" && partnerApprovalStatus === "approved");
  const canManagePartnerPortal = isAdmin || accountRole === "restaurant";

  const pendingPartnerCount = useMemo(() => {
    if (!isAdmin) return 0;
    return partnerUsers.filter(
      (u) =>
        (u.accountRole === "restaurant" || u.accountRole === "delivery_partner") &&
        u.partnerApprovalStatus !== "approved" &&
        u.partnerApprovalStatus !== "rejected"
    ).length;
  }, [isAdmin, partnerUsers]);

  const approvedRestaurantPartners = useMemo(
    () =>
      partnerUsers.filter(
        (u) => u.accountRole === "restaurant" && u.partnerApprovalStatus === "approved"
      ),
    [partnerUsers]
  );

  const ownerDisplayByUid = useMemo(() => {
    const map = new Map();
    for (const u of partnerUsers) {
      map.set(u.uid, u);
    }
    return map;
  }, [partnerUsers]);

  const unassignedDispatchCount = useMemo(() => {
    if (!isAdmin) return 0;
    return orders.filter(
      (o) =>
        o.status !== "delivered" &&
        o.status !== "cancelled" &&
        (!o.riderUid || o.riderUid === "")
    ).length;
  }, [isAdmin, orders]);

  const noPartnerAlertCount = useMemo(() => {
    if (!isAdmin) return 0;
    return orders.filter(
      (o) =>
        o.status !== "delivered" &&
        o.status !== "cancelled" &&
        o.assignmentStatus === "no_partner_available"
    ).length;
  }, [isAdmin, orders]);

  const openSupportTicketsCount = useMemo(
    () => supportTickets.filter((t) => t.status === "open" || t.status === "in_progress").length,
    [supportTickets]
  );

  const menuScopedRestaurants = useMemo(() => {
    if (menuCityFilter === "All") return restaurants;
    if (menuCityFilter === "STATE_HP") {
      const hpSet = new Set(
        CITIES_CONFIG.filter((c) => c.state === "Himachal Pradesh").map((c) => c.city)
      );
      return restaurants.filter((r) => hpSet.has(r.city));
    }
    return restaurants.filter((r) => r.city === menuCityFilter);
  }, [restaurants, menuCityFilter]);

  useEffect(() => {
    if ((!selectedRestId || !menuScopedRestaurants.some((r) => r.id === selectedRestId)) && menuScopedRestaurants.length > 0) {
      setSelectedRestId(menuScopedRestaurants[0].id);
    }
  }, [menuScopedRestaurants, selectedRestId]);

  useEffect(() => {
    if (selectedRestId && isAdmin && activeTab === "menus") {
      onLoadMenuForRestaurant(selectedRestId);
    }
  }, [selectedRestId, isAdmin, activeTab, onLoadMenuForRestaurant]);

  const restLocalities = useMemo(
    () => CITIES_CONFIG.find((c) => c.city === restCity)?.localities || CITIES_CONFIG[0].localities,
    [restCity]
  );

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (cityFilter !== "All") {
        if (cityFilter === "STATE_HP") {
          const hpSet = new Set(
            CITIES_CONFIG.filter((c) => c.state === "Himachal Pradesh").map((c) => c.city)
          );
          if (!hpSet.has(r.city)) return false;
        } else if (r.city !== cityFilter) {
          return false;
        }
      }
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.locality.toLowerCase().includes(q) &&
        !r.cuisines.toLowerCase().includes(q) &&
        !(r.accountEmail || r.email || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [restaurants, searchQuery, cityFilter]);

  useEffect(() => {
    setRestPage(1);
  }, [searchQuery, cityFilter]);

  const REST_PAGE_SIZE = 25;
  const totalRestPages = Math.max(1, Math.ceil(filteredRestaurants.length / REST_PAGE_SIZE));
  const pagedRestaurants = useMemo(
    () => filteredRestaurants.slice((restPage - 1) * REST_PAGE_SIZE, restPage * REST_PAGE_SIZE),
    [filteredRestaurants, restPage]
  );

  const selectedRestaurant = restaurants.find((r) => r.id === selectedRestId) || null;
  const activeMenuItems = selectedRestId ? menuMap[selectedRestId] || [] : [];

  const distributionByOrderId = useMemo(() => {
    const map = new Map();
    for (const d of distributions) {
      map.set(d.orderId || d.id, d);
    }
    return map;
  }, [distributions]);

  const liveOrderCount = orders.filter((o) => !isOrderTerminal(o.status)).length;

  const uniqueOrderRestaurants = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      if (o.restaurantId && o.restaurantName) {
        map.set(o.restaurantId, o.restaurantName);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [orders]);

  const uniqueOrderRiders = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      if (o.riderUid && o.riderName) {
        map.set(o.riderUid, o.riderName);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== "all" && o.status !== orderStatusFilter) return false;
      if (orderRestFilter !== "all" && o.restaurantId !== orderRestFilter) return false;
      if (orderRiderFilter !== "all" && o.riderUid !== orderRiderFilter) return false;
      if (q) {
        const hay = `${o.id} ${o.customerName} ${o.restaurantName} ${o.riderName || ""} ${o.deliveryCity || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderStatusFilter, orderRestFilter, orderRiderFilter, orderSearch]);

  useEffect(() => {
    setOrderPage(1);
  }, [orderStatusFilter, orderRestFilter, orderRiderFilter, orderSearch]);

  const ORDER_PAGE_SIZE = 15;
  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDER_PAGE_SIZE));
  const pagedOrders = useMemo(
    () => filteredOrders.slice((orderPage - 1) * ORDER_PAGE_SIZE, orderPage * ORDER_PAGE_SIZE),
    [filteredOrders, orderPage]
  );

  const orderCountByStatus = useMemo(() => {
    const counts = {};
    for (const st of ORDER_STATUS_ORDER) counts[st] = 0;
    for (const o of orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }
    return counts;
  }, [orders]);

  // Auth & Role Guards
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1C1C1C] dark:bg-neutral-800 text-white flex items-center justify-center">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Partner &amp; Admin Console
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
          Sign in with an authorized account to manage restaurant partners, update menus in real time, and dispatch live orders.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold cursor-pointer"
        >
          Login / Register
        </button>
      </div>
    );
  }

  if (!canManagePartnerPortal) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center justify-center">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Partner or Admin Authorization Required
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-lg mx-auto">
          You are currently signed in as <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100">{user.email}</span> ({accountRole.replace("_", " ")}). Partner kitchen and admin controls require an Admin or Restaurant Partner account.
        </p>
      </div>
    );
  }

  if (isRestaurantOnly && partnerApprovalStatus !== "approved") {
    return (
      <PartnerApprovalGate
        user={user}
        profile={userProfile}
        accountRole="restaurant"
        partnerApprovalStatus={partnerApprovalStatus}
        onBrowseDiscover={onBrowseDiscover}
        onSignOut={onSignOut}
      />
    );
  }

  // Dedicated Tenant-Isolated Restaurant Partner Dashboard
  if (isRestaurantOnly && isApprovedRestaurant) {
    return (
      <RestaurantDashboard
        user={user}
        restaurants={restaurants}
        menuMap={menuMap}
        orders={orders}
        distributions={distributions}
        transactions={transactions}
        payoutsLoading={payoutsLoading}
        commissionConfig={commissionConfig}
        tickets={supportTickets}
        onLoadMenuForRestaurant={onLoadMenuForRestaurant}
        onUpdateRestaurant={onUpdateRestaurant}
        onCreateMenuItem={onCreateMenuItem}
        onUpdateMenuItem={onUpdateMenuItem}
        onDeleteMenuItem={onDeleteMenuItem}
        onUpdateOrderStatus={onUpdateOrderStatus}
      />
    );
  }

  // Super Admin CRUD Helpers
  const resetRestForm = () => {
    setEditingRestId(null);
    setRestName("");
    setRestCity(CITIES_CONFIG[0].city);
    setRestLocality(CITIES_CONFIG[0].localities[0].name);
    setRestCuisines("");
    setRestFeaturedDish("");
    setRestDeliveryTime(25);
    setRestCostForTwo(260);
    setRestOffer("40% OFF up to ₹80");
    setRestImage(FOOD_IMAGES.biryani);
    setRestPureVeg(false);
    setRestOpen(true);
    setRestEmail("");
    setRestPhone("");
    setRestCommissionPct("");
    setRestError(null);
    setShowRestForm(false);
  };

  const openEditRestaurant = (r) => {
    setEditingRestId(r.id);
    setRestName(r.name);
    setRestCity(r.city);
    setRestLocality(r.locality);
    setRestCuisines(r.cuisines);
    setRestFeaturedDish(r.featuredDish);
    setRestDeliveryTime(r.deliveryTimeMins);
    setRestCostForTwo(r.costForTwo);
    setRestOffer(r.offerText);
    setRestImage(r.imageUrl);
    setRestPureVeg(r.isPureVeg);
    setRestOpen(r.isOpen);
    setRestEmail(r.accountEmail || r.email || "");
    setRestPhone(r.phone || "");
    setRestCommissionPct(
      typeof r.commissionPct === "number" ? String(r.commissionPct) : ""
    );
    setRestError(null);
    setShowRestForm(true);
  };

  const handleSaveRestaurant = async (e) => {
    e.preventDefault();
    setRestError(null);
    const err = validateRestaurantInput({
      name: restName,
      city: restCity,
      locality: restLocality,
      cuisines: restCuisines,
      featuredDish: restFeaturedDish,
      deliveryTimeMins: Number(restDeliveryTime),
      costForTwo: Number(restCostForTwo)
    });
    if (err) {
      setRestError(err);
      return;
    }
    const parsedCommission = restCommissionPct.trim() === "" ? null : Number(restCommissionPct);
    if (parsedCommission !== null && (!Number.isFinite(parsedCommission) || parsedCommission < 0 || parsedCommission > 50)) {
      setRestError("Custom restaurant commission must be between 0% and 50%.");
      return;
    }
    setSavingRest(true);
    try {
      const coords = getRestaurantCoords({
        id: editingRestId || `rest_${restName.trim()}_${restLocality}`,
        city: restCity,
        locality: restLocality
      });
      const payload = {
        name: restName.trim(),
        city: restCity,
        locality: restLocality,
        cuisines: restCuisines.trim(),
        featuredDish: restFeaturedDish.trim(),
        deliveryTimeMins: Number(restDeliveryTime),
        costForTwo: Number(restCostForTwo),
        distanceKm: 1.4,
        lat: coords.lat,
        lng: coords.lng,
        rating: 4.5,
        ratingCount: 120,
        offerText: restOffer.trim(),
        imageUrl: restImage,
        isPureVeg: restPureVeg,
        isOpen: restOpen,
        ...(restEmail.trim() ? { accountEmail: restEmail.trim().toLowerCase(), email: restEmail.trim().toLowerCase() } : {}),
        ...(restPhone.trim() ? { phone: restPhone.trim() } : {}),
        ...(parsedCommission !== null ? { commissionPct: parsedCommission } : {})
      };
      if (editingRestId) {
        await onUpdateRestaurant(editingRestId, {
          name: payload.name,
          city: payload.city,
          locality: payload.locality,
          cuisines: payload.cuisines,
          featuredDish: payload.featuredDish,
          deliveryTimeMins: payload.deliveryTimeMins,
          costForTwo: payload.costForTwo,
          lat: payload.lat,
          lng: payload.lng,
          offerText: payload.offerText,
          imageUrl: payload.imageUrl,
          isPureVeg: payload.isPureVeg,
          isOpen: payload.isOpen,
          ...(restEmail.trim() ? { accountEmail: restEmail.trim().toLowerCase(), email: restEmail.trim().toLowerCase() } : {}),
          ...(restPhone.trim() ? { phone: restPhone.trim() } : {}),
          commissionPct: parsedCommission !== null ? parsedCommission : null
        });
      } else {
        await onCreateRestaurant(payload);
      }
      resetRestForm();
    } catch (e2) {
      setRestError(e2 instanceof Error ? e2.message : "Failed to save restaurant partner.");
    } finally {
      setSavingRest(false);
    }
  };

  const resetMenuForm = () => {
    setEditingItemId(null);
    setDishName("");
    setDishCategory("Main Course");
    setDishDesc("");
    setDishPrice(129);
    setDishVeg(true);
    setDishBestseller(false);
    setDishAvailable(true);
    setDishImage(FOOD_IMAGES.paneerTikka);
    setDishCustomizationGroups([]);
    setMenuError(null);
    setShowMenuForm(false);
  };

  const openEditDish = (item) => {
    setEditingItemId(item.id);
    setDishName(item.name);
    setDishCategory(item.category);
    setDishDesc(item.description);
    setDishPrice(item.price);
    setDishVeg(item.isVeg);
    setDishBestseller(item.isBestseller);
    setDishAvailable(item.isAvailable);
    setDishImage(item.imageUrl);
    setDishCustomizationGroups(Array.isArray(item.customizationGroups) ? item.customizationGroups : []);
    setMenuError(null);
    setShowMenuForm(true);
  };

  const handleSaveMenuItem = async (e) => {
    e.preventDefault();
    if (!selectedRestId) return;
    setMenuError(null);
    const err = validateMenuItemInput({
      name: dishName,
      category: dishCategory,
      description: dishDesc,
      price: Number(dishPrice)
    });
    if (err) {
      setMenuError(err);
      return;
    }
    setSavingMenu(true);
    try {
      const normalizedGroups = normalizeCustomizationGroups(dishCustomizationGroups);
      const payload = {
        name: dishName.trim(),
        category: dishCategory.trim(),
        description: dishDesc.trim(),
        price: Number(dishPrice),
        isVeg: dishVeg,
        isBestseller: dishBestseller,
        isAvailable: dishAvailable,
        rating: 4.6,
        imageUrl: dishImage,
        customizationGroups: normalizedGroups
      };
      if (editingItemId) {
        await onUpdateMenuItem(selectedRestId, editingItemId, payload);
      } else {
        await onCreateMenuItem(selectedRestId, payload);
      }
      resetMenuForm();
    } catch (e2) {
      setMenuError(e2 instanceof Error ? e2.message : "Failed to update menu item.");
    } finally {
      setSavingMenu(false);
    }
  };

  const handleSeed = async () => {
    setAdminActionError(null);
    setSeeding(true);
    try {
      await onSeedCatalog();
    } catch (err) {
      setAdminActionError(extractReadableError(err, "Failed to sync catalog."));
    } finally {
      setSeeding(false);
    }
  };

  const resetCouponForm = () => {
    setCouponCode("");
    setCouponTitle("");
    setCouponDesc("");
    setCouponType("percentage");
    setCouponValue(20);
    setCouponMaxDiscount(120);
    setCouponMinOrder(299);
    setCouponUsageLimit(250);
    setCouponValidUntil("2028-12-31");
    setCouponError(null);
    setShowCouponForm(false);
  };

  const handleCreateCouponSubmit = async (e) => {
    e.preventDefault();
    if (!onCreateCoupon) return;
    setCouponError(null);
    const cleanCode = normalizeCouponCode(couponCode);
    if (cleanCode.length < 3) {
      setCouponError("Coupon code must be at least 3 uppercase letters or digits.");
      return;
    }
    const val = Number(couponValue);
    if (!Number.isFinite(val) || val < 1 || (couponType === "percentage" ? val > 90 : val > 5000)) {
      setCouponError(
        couponType === "percentage"
          ? "Percentage discount must be between 1% and 90%."
          : "Fixed discount must be between ₹1 and ₹5,000."
      );
      return;
    }
    const maxCap = couponType === "percentage" ? Math.max(0, Math.round(Number(couponMaxDiscount) || 0)) : Math.round(val);
    const minOrder = Math.max(0, Math.round(Number(couponMinOrder) || 0));
    const usageLimit = Math.max(0, Math.round(Number(couponUsageLimit) || 0));
    const title = couponTitle.trim() || formatCouponBenefit({ discountType: couponType, discountValue: val, maxDiscountAmount: maxCap });
    const description = couponDesc.trim() || `${title} on orders above ₹${minOrder}`;
    if (title.length < 3 || description.length < 3) {
      setCouponError("Title and description must each be at least 3 characters.");
      return;
    }
    setSavingCoupon(true);
    try {
      await onCreateCoupon({
        code: cleanCode,
        title,
        description,
        discountType: couponType,
        discountValue: val,
        maxDiscountAmount: maxCap,
        minOrderAmount: minOrder,
        usageLimit,
        validUntil: couponValidUntil ? `${couponValidUntil}T23:59:59Z` : "2028-12-31T23:59:59Z"
      });
      resetCouponForm();
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Failed to create coupon.");
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleSeedCouponsClick = async () => {
    if (!onSeedDefaultCoupons) return;
    setAdminActionError(null);
    setSeedingCoupons(true);
    try {
      await onSeedDefaultCoupons();
    } catch (err) {
      setAdminActionError(extractReadableError(err, "Failed to sync default coupons."));
    } finally {
      setSeedingCoupons(false);
    }
  };

  const handleAdvanceOrder = async (order, nextStatus, defaultEta) => {
    setAdminActionError(null);
    setBusyOrderId(order.id);
    try {
      await onUpdateOrderStatus(
        order,
        nextStatus,
        order.riderName || "",
        defaultEta
      );
    } catch (err) {
      setAdminActionError(extractReadableError(err, "Failed to advance order status."));
    } finally {
      setBusyOrderId((curr) => (curr === order.id ? null : curr));
    }
  };

  const runAdminAction = async (fn, fallbackMsg) => {
    setAdminActionError(null);
    try {
      await fn();
    } catch (err) {
      setAdminActionError(extractReadableError(err, fallbackMsg));
    }
  };

  const getBadgeCount = (tabId) => {
    if (tabId === "approvals" && pendingPartnerCount > 0) return pendingPartnerCount;
    if (tabId === "dispatch" && unassignedDispatchCount > 0) return unassignedDispatchCount;
    if (tabId === "orders" && liveOrderCount > 0) return liveOrderCount;
    if (tabId === "support" && openSupportTicketsCount > 0) return openSupportTicketsCount;
    return 0;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Console Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
            Cravix Admin Console
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            All 28 States &amp; UTs · {restaurants.length} kitchens · {orders.length} orders · {deliveryPartners.length} riders
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#17191E] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${seeding ? "animate-spin" : ""}`} />
            {seeding ? "Syncing..." : isFirestoreSeeded ? "Sync Catalog" : "Sync All-India Catalog"}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("restaurants");
              resetRestForm();
              setShowRestForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Restaurant
          </button>
        </div>
      </div>

      {/* Single Horizontal Tab Bar */}
      <nav
        aria-label="Admin dashboard sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
      >
        {ADMIN_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const count = getBadgeCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]"
                  : "bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    isActive
                      ? "bg-brand text-white"
                      : "bg-brand/10 text-brand"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {adminActionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-center justify-between gap-2"
        >
          <span>{adminActionError}</span>
          <button
            type="button"
            onClick={() => setAdminActionError(null)}
            className="underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Urgent Operations Banners */}
      {pendingPartnerCount > 0 && activeTab !== "approvals" && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {pendingPartnerCount} partner {pendingPartnerCount === 1 ? "registration" : "registrations"} awaiting Admin approval
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              Review new Restaurant Partner and Delivery Partner applications and approve or reject them.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("approvals")}
            className="px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review Approvals ({pendingPartnerCount})
          </button>
        </div>
      )}

      {noPartnerAlertCount > 0 && activeTab !== "dispatch" && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {noPartnerAlertCount} {noPartnerAlertCount === 1 ? "order needs" : "orders need"} manual delivery partner assignment
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              No online available partner accepted within the 30-second offer window. Assign a rider manually under Dispatch &amp; Fleet.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("dispatch")}
            className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Dispatch &amp; Fleet
          </button>
        </div>
      )}

      {/* TAB: BUSINESS & OPERATIONS OVERVIEW */}
      {activeTab === "overview" && (
        <AdminOverviewTab
          restaurants={restaurants}
          orders={orders}
          deliveryPartners={deliveryPartners}
          partnerUsers={partnerUsers}
          distributions={distributions}
          transactions={transactions}
          onSelectTab={setActiveTab}
          onJumpToOrderStatus={(st) => {
            setOrderStatusFilter(st);
            setActiveTab("orders");
          }}
        />
      )}

      {/* TAB: PARTNER APPROVALS */}
      {activeTab === "approvals" && (
        <PartnerApprovalsTab
          partnerUsers={partnerUsers}
          restaurants={restaurants}
          loading={partnerUsersLoading}
          onReviewPartner={onReviewPartner}
        />
      )}

      {/* TAB: DISPATCH & FLEET */}
      {activeTab === "dispatch" && (
        <AdminDispatchTab
          user={user}
          orders={orders}
          deliveryPartners={deliveryPartners}
          mapsEnabled={mapsEnabled}
          quotaExceeded={quotaExceeded}
          focusedOrderId={focusedDispatchOrderId}
          onClearFocusedOrder={() => setFocusedDispatchOrderId(null)}
          onAdminAssignPartner={onAdminAssignPartner}
          onAdminAutoDispatchOrder={onAdminAutoDispatchOrder}
          onSeedDeliveryFleet={onSeedDeliveryFleet}
        />
      )}

      {/* TAB: RESTAURANT ACCOUNT MIGRATION */}
      {activeTab === "migration" && (
        <RestaurantMigrationTab
          user={user}
          restaurants={restaurants}
          partnerUsers={partnerUsers}
          accountActivityLogs={accountActivityLogs}
        />
      )}

          {/* TAB: RESTAURANTS CRUD */}
          {activeTab === "restaurants" && (
            <div className="space-y-4">
              {showRestForm && (
                <form
                  onSubmit={handleSaveRestaurant}
                  className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {editingRestId ? "Edit Restaurant Partner" : "Onboard New Restaurant Partner"}
                    </h2>
                    <button
                      type="button"
                      onClick={resetRestForm}
                      className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Restaurant Name
                      </label>
                      <input
                        type="text"
                        value={restName}
                        onChange={(e) => setRestName(e.target.value)}
                        placeholder="e.g., Spice Route Kitchen"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        City
                      </label>
                      <select
                        value={restCity}
                        onChange={(e) => {
                          const nextCity = e.target.value;
                          setRestCity(nextCity);
                          const firstLoc = CITIES_CONFIG.find((c) => c.city === nextCity)?.localities[0]?.name || "";
                          setRestLocality(firstLoc);
                        }}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      >
                        {CITIES_CONFIG.map((c) => (
                          <option key={c.city} value={c.city}>
                            {c.city} ({c.state})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Locality
                      </label>
                      <select
                        value={restLocality}
                        onChange={(e) => setRestLocality(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      >
                        {restLocalities.map((l) => (
                          <option key={l.name} value={l.name}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Cuisines
                      </label>
                      <input
                        type="text"
                        value={restCuisines}
                        onChange={(e) => setRestCuisines(e.target.value)}
                        placeholder="e.g., North Indian, Biryani, Tandoor"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Featured Dish
                      </label>
                      <input
                        type="text"
                        value={restFeaturedDish}
                        onChange={(e) => setRestFeaturedDish(e.target.value)}
                        placeholder="e.g., Hyderabadi Dum Biryani"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Food Photography
                      </label>
                      <select
                        value={restImage}
                        onChange={(e) => setRestImage(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      >
                        {IMAGE_GALLERY_OPTIONS.map((opt) => (
                          <option key={opt.url} value={opt.url}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Delivery ETA (mins)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={restDeliveryTime}
                        onChange={(e) => setRestDeliveryTime(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Cost for Two (₹)
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={20000}
                        value={restCostForTwo}
                        onChange={(e) => setRestCostForTwo(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Promo Offer Text
                      </label>
                      <input
                        type="text"
                        value={restOffer}
                        onChange={(e) => setRestOffer(e.target.value)}
                        placeholder="e.g., 50% OFF up to ₹100"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Login / Contact Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={restEmail}
                        onChange={(e) => setRestEmail(e.target.value)}
                        placeholder="owner@kitchen.in"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Kitchen Phone (Optional)
                      </label>
                      <input
                        type="tel"
                        value={restPhone}
                        onChange={(e) => setRestPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Custom Commission % (Blank = Platform Default {commissionConfig?.restaurantCommissionPct ?? 18}%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={restCommissionPct}
                        onChange={(e) => setRestCommissionPct(e.target.value)}
                        placeholder={`Default (${commissionConfig?.restaurantCommissionPct ?? 18}%)`}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restPureVeg}
                        onChange={(e) => setRestPureVeg(e.target.checked)}
                        className="accent-[#24963F]"
                      />
                      Pure Veg Kitchen
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restOpen}
                        onChange={(e) => setRestOpen(e.target.checked)}
                        className="accent-brand"
                      />
                      Accepting Online Orders
                    </label>
                  </div>

                  {restError && (
                    <p className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-lg">
                      {restError}
                    </p>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={savingRest}
                      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
                    >
                      {savingRest ? "Saving..." : editingRestId ? "Save Partner Changes" : "Create Partner Restaurant"}
                    </button>
                  </div>
                </form>
              )}

              {/* Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search partners by name, locality, cuisine, or email..."
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand"
                  />
                </div>
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="px-3.5 py-2.5 text-sm bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                >
                  <option value="All">All Cities &amp; States ({restaurants.length})</option>
                  <option value="STATE_HP">All Himachal Pradesh (12 Districts)</option>
                  {CITIES_CONFIG.map((c) => (
                    <option key={c.city} value={c.city}>
                      {c.city} ({c.state})
                    </option>
                  ))}
                </select>
              </div>

              {/* Partners Table */}
              <div className="bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229] text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                        <th className="py-3 px-4">Partner</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Owner Account</th>
                        <th className="py-3 px-4 text-right">Comm.</th>
                        <th className="py-3 px-4 text-right">ETA</th>
                        <th className="py-3 px-4 text-right">Cost / 2</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                      {pagedRestaurants.map((r) => {
                        const currentOwner = r.ownerId ? ownerDisplayByUid.get(r.ownerId) : null;
                        const hasLinkedAccount = Boolean(r.accountUid || (r.ownerId && r.ownerId !== "platform_catalog"));
                        return (
                          <tr key={r.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/40">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-11 h-9 rounded-lg overflow-hidden shrink-0 bg-neutral-100 dark:bg-neutral-800">
                                  <FoodImage
                                    src={r.imageUrl}
                                    alt={r.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-[#1C1C1C] dark:text-neutral-100 truncate max-w-[200px]">
                                    {r.name}
                                  </div>
                                  <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate max-w-[200px]">
                                    {r.cuisines}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                              {r.locality}, {r.city}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              {onAssignRestaurantOwner ? (
                                <div className="space-y-1">
                                  <select
                                    aria-label={`Assign owner for ${r.name}`}
                                    value={r.ownerId || ""}
                                    onChange={(e) => runAdminAction(() => onAssignRestaurantOwner(r.id, e.target.value), "Failed to assign restaurant owner.")}
                                    className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100 max-w-[195px]"
                                  >
                                    <option value="">Unclaimed Catalog</option>
                                    {approvedRestaurantPartners.map((owner) => (
                                      <option key={owner.uid} value={owner.uid}>
                                        {owner.displayName} ({owner.email || owner.uid.slice(0, 6)})
                                      </option>
                                    ))}
                                  </select>
                                  <div className={`text-[10px] font-semibold ${r.accountStatus === "suspended" ? "text-brand" : hasLinkedAccount ? "text-[#24963F]" : "text-amber-600"}`}>
                                    {r.accountStatus === "suspended"
                                      ? "Suspended"
                                      : hasLinkedAccount
                                        ? r.accountEmail || currentOwner?.email || "Account linked"
                                        : "No login account"}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-neutral-500 dark:text-neutral-400">
                                  {currentOwner ? currentOwner.email || currentOwner.displayName : "Unclaimed Catalog"}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right text-xs font-semibold tabular-nums text-neutral-700 dark:text-neutral-300">
                              {typeof r.commissionPct === "number" ? `${r.commissionPct}%` : `${commissionConfig?.restaurantCommissionPct ?? 18}%`}
                            </td>
                            <td className="py-3 px-4 text-right text-xs font-medium text-[#1C1C1C] dark:text-neutral-200 tabular-nums">
                              {r.deliveryTimeMins}m
                            </td>
                            <td className="py-3 px-4 text-right text-xs font-medium text-[#1C1C1C] dark:text-neutral-200 tabular-nums">
                              {formatCurrency(r.costForTwo)}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => runAdminAction(() => onUpdateRestaurant(r.id, { isOpen: !r.isOpen }), "Failed to toggle restaurant status.")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                  r.isOpen
                                    ? "bg-[#24963F]/10 dark:bg-[#24963F]/20 text-[#24963F]"
                                    : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                                }`}
                              >
                                {r.isOpen ? "Open" : "Paused"}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedRestId(r.id);
                                    setActiveTab("menus");
                                  }}
                                  title="Manage Menu"
                                  className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
                                >
                                  Menu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditRestaurant(r)}
                                  aria-label={`Edit ${r.name}`}
                                  className="p-1.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => runAdminAction(() => onDeleteRestaurant(r.id), "Failed to delete restaurant.")}
                                  aria-label={`Delete ${r.name}`}
                                  className="p-1.5 rounded-lg text-neutral-400 dark:text-neutral-500 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {totalRestPages > 1 && (
                  <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="tabular-nums">
                      Showing {(restPage - 1) * REST_PAGE_SIZE + 1}–{Math.min(restPage * REST_PAGE_SIZE, filteredRestaurants.length)} of {filteredRestaurants.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={restPage <= 1}
                        onClick={() => setRestPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
                      >
                        Prev
                      </button>
                      <span className="font-semibold tabular-nums">
                        {restPage} / {totalRestPages}
                      </span>
                      <button
                        type="button"
                        disabled={restPage >= totalRestPages}
                        onClick={() => setRestPage((p) => Math.min(totalRestPages, p + 1))}
                        className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: MENU UPDATES */}
          {activeTab === "menus" && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
                  <Store className="w-5 h-5 text-brand shrink-0 hidden sm:block" />
                  <select
                    value={menuCityFilter}
                    onChange={(e) => setMenuCityFilter(e.target.value)}
                    aria-label="Filter kitchens by state or city"
                    className="px-3 py-2 text-xs font-semibold border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                  >
                    <option value="All">All Regions ({restaurants.length})</option>
                    <option value="STATE_HP">Himachal Pradesh (All 12 Districts)</option>
                    {CITIES_CONFIG.map((c) => (
                      <option key={c.city} value={c.city}>
                        {c.city} ({c.state})
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedRestId}
                    onChange={(e) => setSelectedRestId(e.target.value)}
                    className="w-full sm:max-w-sm px-3.5 py-2 text-sm font-semibold border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                  >
                    {menuScopedRestaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.locality}, {r.city})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedRestaurant && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {[10, 20, 30].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        disabled={loweringPrices}
                        onClick={async () => {
                          setAdminActionError(null);
                          setLoweringPrices(true);
                          try {
                            await onBulkLowerMenuPrices(selectedRestaurant.id, pct);
                          } catch (err) {
                            setAdminActionError(err instanceof Error ? err.message : "Failed to lower menu prices.");
                          } finally {
                            setLoweringPrices(false);
                          }
                        }}
                        className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:border-[#24963F] hover:text-[#24963F] text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 transition-colors cursor-pointer"
                      >
                        -{pct}% All Dishes
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        resetMenuForm();
                        setShowMenuForm(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Dish to Menu
                    </button>
                  </div>
                )}
              </div>

              {showMenuForm && selectedRestaurant && (
                <form
                  onSubmit={handleSaveMenuItem}
                  className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {editingItemId ? `Edit Dish — ${selectedRestaurant.name}` : `New Dish — ${selectedRestaurant.name}`}
                    </h3>
                    <button
                      type="button"
                      onClick={resetMenuForm}
                      className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Dish Name
                      </label>
                      <input
                        type="text"
                        value={dishName}
                        onChange={(e) => setDishName(e.target.value)}
                        placeholder="e.g., Lucknowi Mutton Biryani"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Category
                      </label>
                      <input
                        type="text"
                        value={dishCategory}
                        onChange={(e) => setDishCategory(e.target.value)}
                        placeholder="Bestsellers, Main Course..."
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Price (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        value={dishPrice}
                        onChange={(e) => setDishPrice(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Description
                      </label>
                      <input
                        type="text"
                        value={dishDesc}
                        onChange={(e) => setDishDesc(e.target.value)}
                        maxLength={280}
                        placeholder="Short appetizing description"
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Dish Photo
                      </label>
                      <select
                        value={dishImage}
                        onChange={(e) => setDishImage(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      >
                        {IMAGE_GALLERY_OPTIONS.map((opt) => (
                          <option key={opt.url} value={opt.url}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-6">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dishVeg}
                        onChange={(e) => setDishVeg(e.target.checked)}
                        className="accent-[#24963F]"
                      />
                      Vegetarian
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dishBestseller}
                        onChange={(e) => setDishBestseller(e.target.checked)}
                        className="accent-brand"
                      />
                      Mark as Bestseller
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dishAvailable}
                        onChange={(e) => setDishAvailable(e.target.checked)}
                        className="accent-[#24963F]"
                      />
                      In Stock / Available
                    </label>
                  </div>

                  <CustomizationGroupBuilder
                    groups={dishCustomizationGroups}
                    dishContext={{ name: dishName, category: dishCategory, isVeg: dishVeg }}
                    onChange={setDishCustomizationGroups}
                  />

                  {menuError && (
                    <p className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-lg">
                      {menuError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingMenu}
                      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
                    >
                      {savingMenu ? "Saving..." : editingItemId ? "Update Dish" : "Add Dish"}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800">
                {activeMenuItems.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Utensils className="w-7 h-7 text-neutral-300 dark:text-neutral-600 mx-auto" />
                    <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
                      No menu dishes found for {selectedRestaurant?.name || "this partner"}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Click &quot;Add Dish to Menu&quot; above to publish items immediately.
                    </p>
                  </div>
                ) : (
                  activeMenuItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-16 h-12 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0">
                          <FoodImage
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <VegBadge isVeg={item.isVeg} size="sm" />
                            <span className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                              {item.name}
                            </span>
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                            {item.category} · {formatCurrency(item.price)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            runAdminAction(
                              () => onUpdateMenuItem(selectedRestId, item.id, { price: Math.max(19, item.price - 20) }),
                              "Failed to lower dish price."
                            )
                          }
                          title="Lower dish price by ₹20"
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:border-[#24963F] hover:text-[#24963F] text-xs font-bold text-neutral-700 dark:text-neutral-200 tabular-nums cursor-pointer"
                        >
                          -₹20
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAdminAction(
                              () => onUpdateMenuItem(selectedRestId, item.id, { isAvailable: !item.isAvailable }),
                              "Failed to update item availability."
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            item.isAvailable
                              ? "bg-[#24963F]/10 dark:bg-[#24963F]/20 text-[#24963F]"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                          }`}
                        >
                          {item.isAvailable ? "Available" : "Sold Out"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDish(item)}
                          aria-label={`Edit ${item.name}`}
                          className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAdminAction(() => onDeleteMenuItem(selectedRestId, item.id), "Failed to delete dish.")}
                          aria-label={`Delete ${item.name}`}
                          className="p-2 rounded-lg text-neutral-400 dark:text-neutral-500 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB: LIVE ORDERS */}
          {activeTab === "orders" && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-[#1C1C1C] dark:text-neutral-100">Order Workflow:</strong>{" "}
                  <span className="font-semibold">
                    Order Placed → Restaurant Accepted → Finding Delivery Partner → Delivery Partner Assigned → Partner Reached Restaurant → Order Picked Up → Out for Delivery → Delivered
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order ID, customer, kitchen..."
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs"
                  />
                </div>
                <select
                  value={orderRestFilter}
                  onChange={(e) => setOrderRestFilter(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs"
                >
                  <option value="all">All Restaurants ({uniqueOrderRestaurants.length})</option>
                  {uniqueOrderRestaurants.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
                <select
                  value={orderRiderFilter}
                  onChange={(e) => setOrderRiderFilter(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs"
                >
                  <option value="all">All Delivery Partners ({uniqueOrderRiders.length})</option>
                  {uniqueOrderRiders.map(([uid, name]) => (
                    <option key={uid} value={uid}>{name}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderStatusFilter("all")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    orderStatusFilter === "all"
                      ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]"
                      : "bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  All ({orders.length})
                </button>
                {ORDER_STATUS_ORDER.map((st) => {
                  const meta = getOrderStatusMeta(st);
                  const count = orderCountByStatus[st] || 0;
                  const selected = orderStatusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                        selected
                          ? "bg-brand text-white"
                          : "bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300"
                      }`}
                    >
                      {meta.label} ({count})
                    </button>
                  );
                })}
              </div>

              {pagedOrders.length === 0 ? (
                <div className="p-12 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                    No matching orders found
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Adjust your search, restaurant, rider, or status filter above.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pagedOrders.map((order) => {
                    const statusMeta = getOrderStatusMeta(order.status);
                    const stepIdx = getOrderStepIndex(order.status);
                    const transitions = getAuthorizedNextTransitions({
                      order,
                      userUid: user.uid,
                      accountRole,
                      isAdmin
                    });
                    const isBusy = busyOrderId === order.id;
                    const logsOpen = expandedLogsOrderId === order.id;
                    return (
                      <div
                        key={order.id}
                        className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                                #{order.id.slice(-8).toUpperCase()}
                              </span>
                              <span className="text-neutral-400">·</span>
                              <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100">
                                {order.customerName}
                              </span>
                              <span className="text-neutral-400">·</span>
                              <span className="text-neutral-600 dark:text-neutral-400">
                                {order.restaurantName}
                              </span>
                              <span className="text-neutral-400">·</span>
                              <span className={`font-semibold ${statusMeta.colorClass}`}>
                                {statusMeta.label}
                              </span>
                              {order.couponCode && (
                                <>
                                  <span className="text-neutral-400">·</span>
                                  <span className="font-mono font-semibold text-[#24963F]">
                                    Coupon {order.couponCode} (-{formatCurrency(order.discount || 0)})
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="text-xs text-neutral-600 dark:text-neutral-400">
                              {(order.items || []).map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                            </p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              Deliver to: {order.deliveryAddress} · Total:{" "}
                              <span className="font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                                {formatCurrency(order.totalAmount)}
                              </span>
                              {order.riderName ? (
                                <span className="ml-2">
                                  · Rider: <strong className="text-neutral-700 dark:text-neutral-200">{order.riderName}</strong>
                                </span>
                              ) : order.status === "finding_partner" ? (
                                <span className="ml-2 font-semibold text-sky-600 dark:text-sky-400">
                                  · {order.assignmentStatus === "no_partner_available"
                                    ? "No available partner — Admin alert sent"
                                    : order.pendingOfferRiderName
                                      ? `Offering to ${order.pendingOfferRiderName}...`
                                      : "Matching nearest partner..."}
                                </span>
                              ) : null}
                              {order.deliveryType === "scheduled" && order.scheduledSlotLabel && (
                                <span className="ml-2 font-semibold text-amber-700 dark:text-amber-400">
                                  · Scheduled: {order.scheduledSlotLabel}
                                </span>
                              )}
                            </p>
                            {(() => {
                              const dist = distributionByOrderId.get(order.id);
                              if (!dist) return null;
                              return (
                                <p className="text-[11px] text-neutral-600 dark:text-neutral-300 tabular-nums">
                                  <span className="font-semibold text-[#24963F]">Split Verified:</span>{" "}
                                  Restaurant {formatExactCurrency(dist.restaurantAmount)} · Rider{" "}
                                  {formatExactCurrency(dist.deliveryPartnerAmount)} · Platform{" "}
                                  {formatExactCurrency(dist.adminAmount)} ({dist.restaurantSettlementStatus})
                                </p>
                              );
                            })()}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {transitions.length > 0 ? (
                              transitions.map((tr) => {
                                const isCancel = tr.kind === "cancel";
                                const needsRiderAssignment =
                                  tr.status === "partner_assigned" && !order.riderUid;
                                return (
                                  <button
                                    key={tr.status}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      needsRiderAssignment
                                        ? (() => {
                                            setFocusedDispatchOrderId(order.id);
                                            setActiveTab("dispatch");
                                          })()
                                        : handleAdvanceOrder(order, tr.status, tr.defaultEtaMins)
                                    }
                                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                                      isCancel
                                        ? "border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1F2229] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50"
                                        : needsRiderAssignment
                                          ? "bg-sky-600 hover:bg-sky-700 text-white"
                                          : tr.status === "delivered"
                                            ? "bg-[#24963F] hover:bg-[#1e7f34] text-white"
                                            : "bg-brand hover:bg-brand-dark text-white"
                                    }`}
                                  >
                                    {!isCancel && <Check className="w-3.5 h-3.5" />}
                                    {isBusy
                                      ? "Updating..."
                                      : isCancel
                                        ? "Cancel Order"
                                        : needsRiderAssignment
                                          ? "Assign Rider in Dispatch"
                                          : tr.status === "confirmed"
                                            ? "Accept & Dispatch Rider"
                                            : `Mark ${tr.label}`}
                                  </button>
                                );
                              })
                            ) : (
                              <span className={`text-xs font-semibold ${statusMeta.colorClass}`}>
                                {order.status === "delivered"
                                  ? "Completed & Locked"
                                  : order.status === "cancelled"
                                    ? "Cancelled & Locked"
                                    : statusMeta.label}
                              </span>
                            )}
                            {isAdmin &&
                              order.status === "finding_partner" &&
                              !order.riderUid &&
                              onAdminAutoDispatchOrder && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runAdminAction(async () => {
                                      setBusyOrderId(order.id);
                                      try {
                                        await onAdminAutoDispatchOrder(order);
                                      } finally {
                                        setBusyOrderId((curr) => (curr === order.id ? null : curr));
                                      }
                                    }, "Failed to retry auto-dispatch.")
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-50 text-xs font-bold whitespace-nowrap cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Retry Auto-Dispatch
                                </button>
                              )}
                            {isAdmin &&
                              !order.riderUid &&
                              !isOrderTerminal(order.status) &&
                              order.status !== "placed" &&
                              onAdminAssignPartner && (() => {
                                const { pickup } = resolveOrderPickupAndDropCoords(order);
                                const rankedRiders = rankEligiblePartners({
                                  partners: deliveryPartners,
                                  restaurantLat: pickup.lat,
                                  restaurantLng: pickup.lng,
                                  excludedRiderUids: [],
                                  cityFilter: order.deliveryCity
                                });
                                const chosenUid = inlinePartnerByOrderId[order.id] || "";
                                return (
                                  <div className="inline-flex items-center gap-1.5">
                                    <select
                                      aria-label={`Quick assign rider for ${order.id}`}
                                      value={chosenUid}
                                      onChange={(e) =>
                                        setInlinePartnerByOrderId((prev) => ({
                                          ...prev,
                                          [order.id]: e.target.value
                                        }))
                                      }
                                      className="px-2.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100 max-w-[210px]"
                                    >
                                      <option value="">
                                        {rankedRiders.length === 0
                                          ? "No online rider free"
                                          : `Quick assign rider (${rankedRiders.length})...`}
                                      </option>
                                      {rankedRiders.slice(0, 25).map((p) => (
                                        <option key={p.uid} value={p.uid}>
                                          {isSeededFleetPartnerId(p.uid) ? "[Fleet Hub]" : "[Live Rider]"} {p.displayName} · {formatDistanceKm(p.distanceKm)}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={isBusy || !chosenUid}
                                      onClick={() =>
                                        runAdminAction(async () => {
                                          const partner = deliveryPartners.find((p) => p.uid === chosenUid);
                                          if (!partner) {
                                            throw new Error("Select an online available rider first.");
                                          }
                                          setBusyOrderId(order.id);
                                          try {
                                            await onAdminAssignPartner(order, partner, false);
                                            setInlinePartnerByOrderId((prev) => {
                                              const next = { ...prev };
                                              delete next[order.id];
                                              return next;
                                            });
                                          } finally {
                                            setBusyOrderId((curr) => (curr === order.id ? null : curr));
                                          }
                                        }, "Failed to assign delivery partner.")
                                      }
                                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                                    >
                                      <Radar className="w-3.5 h-3.5" />
                                      Assign
                                    </button>
                                  </div>
                                );
                              })()}
                            <button
                              type="button"
                              onClick={() => setExpandedLogsOrderId(logsOpen ? null : order.id)}
                              className="px-2.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              Logs
                            </button>
                          </div>
                        </div>

                        {logsOpen && <AssignmentLogsList orderId={order.id} />}

                        {order.status !== "cancelled" && (
                          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-4 sm:grid-cols-8 gap-1.5 text-[10px]">
                            {ORDER_WORKFLOW_STEPS.map((step, idx) => {
                              const done = idx <= stepIdx;
                              const current = idx === stepIdx;
                              return (
                                <div key={step.key} className="space-y-1 min-w-0">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      done
                                        ? current && order.status !== "delivered"
                                          ? "bg-brand"
                                          : "bg-[#24963F]"
                                        : "bg-neutral-200 dark:bg-neutral-800"
                                    }`}
                                  />
                                  <div
                                    className={`truncate font-medium ${
                                      current
                                        ? "text-[#1C1C1C] dark:text-neutral-100 font-bold"
                                        : done
                                          ? "text-neutral-600 dark:text-neutral-300"
                                          : "text-neutral-400 dark:text-neutral-500"
                                    }`}
                                  >
                                    {step.shortLabel}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {totalOrderPages > 1 && (
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="tabular-nums">
                        Showing {(orderPage - 1) * ORDER_PAGE_SIZE + 1}–{Math.min(orderPage * ORDER_PAGE_SIZE, filteredOrders.length)} of {filteredOrders.length} orders
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={orderPage <= 1}
                          onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
                        >
                          Prev
                        </button>
                        <span className="font-semibold tabular-nums">
                          {orderPage} / {totalOrderPages}
                        </span>
                        <button
                          type="button"
                          disabled={orderPage >= totalOrderPages}
                          onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                          className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB: PROMO COUPONS */}
          {activeTab === "coupons" && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                    <Tag className="w-4 h-4 text-brand" />
                    <span>Checkout Discount Coupons</span>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Create percentage or fixed-amount promo codes validated live against Firestore at checkout.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={seedingCoupons}
                    onClick={handleSeedCouponsClick}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${seedingCoupons ? "animate-spin" : ""}`} />
                    Seed Starter Coupons
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetCouponForm();
                      setShowCouponForm(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Create Coupon
                  </button>
                </div>
              </div>

              {showCouponForm && (
                <form
                  onSubmit={handleCreateCouponSubmit}
                  className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                      New Promo Coupon
                    </h3>
                    <button
                      type="button"
                      onClick={resetCouponForm}
                      className="text-xs font-semibold text-neutral-500 hover:text-[#1C1C1C] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Promo Code
                      </label>
                      <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        placeholder="e.g., CRAVIX25"
                        maxLength={32}
                        className="w-full px-3 py-2 text-sm font-mono uppercase border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Discount Type
                      </label>
                      <select
                        value={couponType}
                        onChange={(e) => setCouponType(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      >
                        <option value="percentage">Percentage (%)</option>
                        <option value="fixed">Fixed Amount (₹)</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        {couponType === "percentage" ? "Discount (%)" : "Discount Amount (₹)"}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={couponType === "percentage" ? 90 : 5000}
                        value={couponValue}
                        onChange={(e) => setCouponValue(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    {couponType === "percentage" && (
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                          Max Cap (₹, 0 = none)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          value={couponMaxDiscount}
                          onChange={(e) => setCouponMaxDiscount(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Min Order Subtotal (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50000}
                        value={couponMinOrder}
                        onChange={(e) => setCouponMinOrder(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Usage Limit (0 = Unlimited)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        value={couponUsageLimit}
                        onChange={(e) => setCouponUsageLimit(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Valid Until
                      </label>
                      <input
                        type="date"
                        value={couponValidUntil}
                        onChange={(e) => setCouponValidUntil(e.target.value)}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Offer Title (optional)
                      </label>
                      <input
                        type="text"
                        value={couponTitle}
                        onChange={(e) => setCouponTitle(e.target.value)}
                        placeholder="e.g., 20% OFF up to ₹120"
                        maxLength={80}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Description (optional)
                      </label>
                      <input
                        type="text"
                        value={couponDesc}
                        onChange={(e) => setCouponDesc(e.target.value)}
                        placeholder="Short checkout offer description"
                        maxLength={180}
                        className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>

                  {couponError && (
                    <p className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-lg">
                      {couponError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingCoupon}
                      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {savingCoupon ? "Saving..." : "Publish Coupon"}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800">
                {coupons.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Tag className="w-7 h-7 text-neutral-300 dark:text-neutral-600 mx-auto" />
                    <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                      No promo coupons in Firestore yet
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Click &quot;Seed Starter Coupons&quot; or &quot;Create Coupon&quot; above to enable checkout discounts.
                    </p>
                  </div>
                ) : (
                  coupons.map((c) => (
                    <div
                      key={c.code}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                            {c.code}
                          </span>
                          <span className="font-semibold text-[#24963F]">
                            {formatCouponBenefit(c)}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className={c.isActive ? "font-semibold text-[#24963F]" : "font-semibold text-neutral-500"}>
                            {c.isActive ? "Active" : "Paused"}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {c.description}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                          Min order {formatCurrency(c.minOrderAmount || 0)} · Redeemed {c.usedCount || 0}
                          {c.usageLimit > 0 ? ` / ${c.usageLimit}` : " (Unlimited)"}
                          {c.validUntil ? ` · Valid until ${String(c.validUntil).slice(0, 10)}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onToggleCouponActive &&
                            runAdminAction(() => onToggleCouponActive(c), "Failed to update coupon status.")
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            c.isActive
                              ? "bg-[#24963F]/10 dark:bg-[#24963F]/20 text-[#24963F]"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                          }`}
                        >
                          {c.isActive ? "Active" : "Paused"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDeleteCoupon &&
                            runAdminAction(() => onDeleteCoupon(c.code), "Failed to delete coupon.")
                          }
                          aria-label={`Delete coupon ${c.code}`}
                          className="p-2 rounded-lg text-neutral-400 dark:text-neutral-500 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB: PAYMENT SPLITS & SETTLEMENTS */}
          {activeTab === "payouts" && (
            <EarningsSettlementTab
              mode="admin"
              user={user}
              distributions={distributions}
              transactions={transactions}
              orders={orders}
              commissionConfig={commissionConfig}
              loading={payoutsLoading}
              onSaveCommissionConfig={onSaveCommissionConfig}
              onUpdateSettlement={onUpdateSettlement}
              onBatchSettle={onBatchSettle}
              onDistributeOrder={onDistributeOrder}
            />
          )}

          {/* TAB: SUPPORT TICKETS */}
          {activeTab === "support" && (
            <SupportTicketsPanel
              user={user}
              userProfile={userProfile}
              accountRole="admin"
              isAdmin={true}
              tickets={supportTickets}
              orders={orders}
            />
          )}
    </div>
  );
};

export { AdminDashboard };
