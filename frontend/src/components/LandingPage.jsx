import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  LogIn,
  Mail,
  MapPin,
  Moon,
  Search,
  Send,
  ShoppingBag,
  Store,
  Sun,
  X
} from "lucide-react";
import { CITIES_CONFIG, CUISINE_CATEGORIES, FOOD_IMAGES } from "../data/seedCatalog";
import { FIREBASE_PROJECT_ID } from "../firebase";
import { FoodImage } from "./FoodImage";

const LANDING_FAQS = [
  {
    id: "faq-order-cities",
    category: "Ordering",
    question: "Which cities and towns does Cravix deliver to?",
    answer: "Cravix operates across hubs in all 28 Indian states and 8 union territories, covering major metro neighbourhoods as well as surrounding districts and towns."
  },
  {
    id: "faq-payments",
    category: "Ordering",
    question: "What payment methods are accepted at checkout?",
    answer: "You can pay securely online via UPI, cards, netbanking, or wallets through Razorpay checkout, with instant order confirmation and live kitchen status updates."
  },
  {
    id: "faq-tracking",
    category: "Ordering",
    question: "How do I track my food once an order is placed?",
    answer: "As soon as your order is confirmed, open your Live Orders tracker to watch real-time kitchen prep, rider assignment, pickup, and doorstep delivery milestones."
  },
  {
    id: "faq-restaurant-join",
    category: "Restaurants",
    question: "How can my restaurant or cloud kitchen partner with Cravix?",
    answer: "Click Register and select Restaurant Partner. You can list a new kitchen or claim an existing listed outlet—once verified by Cravix Admin, your live menu and order dashboard unlocks."
  },
  {
    id: "faq-restaurant-payouts",
    category: "Restaurants",
    question: "How do restaurant order splits and payouts work?",
    answer: "Each paid order automatically calculates the restaurant share, delivery payout, and platform fee transparently, with settled payout history visible directly inside your dashboard."
  },
  {
    id: "faq-rider-join",
    category: "Delivery",
    question: "How do I join as a Cravix Delivery Partner?",
    answer: "Register using the Delivery Partner role with your phone number, city, and vehicle type. After quick Admin verification, you can go online to receive nearby pickup offers and track earnings."
  }
];
const ROLE_OPTIONS = [
  {
    id: "customer",
    title: "Customer",
    subtitle: "Order all favorite dishes across 28 Indian states & 8 UTs with live tracking.",
    icon: ShoppingBag
  },
  {
    id: "restaurant",
    title: "Restaurant Partner",
    subtitle: "List your kitchen, manage live dish menus & confirm orders after Admin approval.",
    icon: Store
  },
  {
    id: "delivery_partner",
    title: "Delivery Partner",
    subtitle: "Accept ready pickups & deliver across India once verified and approved by Admin.",
    icon: Bike
  }
];
const LandingPage = ({
  user,
  needsRegistration,
  theme,
  onToggleTheme,
  onEmailLogin,
  onGoogleLogin,
  onRegister,
  onSignOut,
  authBusy,
  authError,
  authProviderNeedsSetup = false,
  onClearAuthError,
  defaultLocation,
  restaurants = []
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState("register");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [role, setRole] = useState("customer");
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [city, setCity] = useState(defaultLocation.city || CITIES_CONFIG[0].city);
  const [locality, setLocality] = useState(
    defaultLocation.locality === "All Localities" ? CITIES_CONFIG[0].localities[0].name : defaultLocation.locality || CITIES_CONFIG[0].localities[0].name
  );
  const [phone, setPhone] = useState("");
  const [partnerBusinessName, setPartnerBusinessName] = useState("");
  const [partnerCuisines, setPartnerCuisines] = useState("North Indian, Biryani, Tandoor");
  const [restaurantMode, setRestaurantMode] = useState("new");
  const [claimedRestaurantId, setClaimedRestaurantId] = useState("");
  const [vehicleType, setVehicleType] = useState("Motorcycle / Scooter");
  const [formError, setFormError] = useState(null);
  const [cityFilterQuery, setCityFilterQuery] = useState("");
  const [showAllStates, setShowAllStates] = useState(false);
  const [faqCategory, setFaqCategory] = useState("All");
  const [openFaqId, setOpenFaqId] = useState(LANDING_FAQS[0].id);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactTopic, setContactTopic] = useState("General Inquiry");
  const [contactMessage, setContactMessage] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState(null);
  const [contactSubmittedId, setContactSubmittedId] = useState("");

  const visibleFaqs = useMemo(() => {
    if (faqCategory === "All") return LANDING_FAQS;
    return LANDING_FAQS.filter((item) => item.category === faqCategory);
  }, [faqCategory]);
  const unclaimedRestaurants = useMemo(() => {
    return (restaurants || [])
      .filter((r) => !r.ownerId || r.ownerId === "platform_catalog")
      .sort((a, b) => {
        const aCity = a.city === city ? 0 : 1;
        const bCity = b.city === city ? 0 : 1;
        if (aCity !== bCity) return aCity - bCity;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
  }, [restaurants, city]);
  const cityLocalities = useMemo(() => {
    return CITIES_CONFIG.find((c) => c.city === city)?.localities || CITIES_CONFIG[0].localities;
  }, [city]);
  const filteredCityCards = useMemo(() => {
    const q = cityFilterQuery.trim().toLowerCase();
    if (q) {
      return CITIES_CONFIG.filter(
        (c) => c.city.toLowerCase().includes(q) || c.state.toLowerCase().includes(q) || c.localities.some((l) => l.name.toLowerCase().includes(q))
      );
    }
    return showAllStates ? CITIES_CONFIG : CITIES_CONFIG.slice(0, 12);
  }, [cityFilterQuery, showAllStates]);
  const showAuthModal = modalOpen || needsRegistration;
  const openModal = (tab, preselectedRole, preselectedCity) => {
    onClearAuthError();
    setFormError(null);
    setAuthTab(tab);
    if (preselectedRole === "customer" || preselectedRole === "restaurant" || preselectedRole === "delivery_partner") {
      setRole(preselectedRole);
    }
    if (preselectedCity) {
      setCity(preselectedCity);
      const firstLoc = CITIES_CONFIG.find((c) => c.city === preselectedCity)?.localities[0]?.name || "";
      if (firstLoc) setLocality(firstLoc);
    }
    if (user?.displayName && !displayName) {
      setDisplayName(user.displayName);
    }
    setModalOpen(true);
  };
  const handleCityChange = (nextCity) => {
    setCity(nextCity);
    const firstLoc = CITIES_CONFIG.find((c) => c.city === nextCity)?.localities[0]?.name || "Central";
    setLocality(firstLoc);
  };
  const handleEmailLoginSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    onClearAuthError();
    const emailClean = loginEmail.trim();
    if (!emailClean || !emailClean.includes("@")) {
      setFormError("Please enter a valid email address.");
      return;
    }
    if (loginPassword.length < 6) {
      setFormError("Please enter your password (at least 6 characters).");
      return;
    }
    await onEmailLogin(emailClean, loginPassword);
  };
  const validateRegistrationCommon = () => {
    const effectiveName = (displayName || user?.displayName || "").trim();
    if (effectiveName.length < 2) {
      return "Please enter your full name (at least 2 characters).";
    }
    if (role === "restaurant" && restaurantMode === "claim" && !claimedRestaurantId) {
      return "Please select the existing restaurant you want to manage.";
    }
    if (role === "restaurant" && partnerBusinessName.trim().length < 2) {
      return "Please enter your Restaurant / Kitchen name.";
    }
    if (role === "delivery_partner" && phone.trim().length < 7) {
      return "Please enter a valid contact phone number for deliveries.";
    }
    return null;
  };
  const handleSelectClaimRestaurant = (restId) => {
    setClaimedRestaurantId(restId);
    const matched = unclaimedRestaurants.find((r) => r.id === restId);
    if (matched) {
      setPartnerBusinessName(matched.name || "");
      setPartnerCuisines(matched.cuisines || "Indian, Multi-Cuisine");
      if (matched.city) setCity(matched.city);
      if (matched.locality) setLocality(matched.locality);
    }
  };
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    onClearAuthError();
    const commonErr = validateRegistrationCommon();
    if (commonErr) {
      setFormError(commonErr);
      return;
    }
    if (!needsRegistration && !user) {
      const emailClean = regEmail.trim();
      if (!emailClean || !emailClean.includes("@")) {
        setFormError("Please enter a valid email address.");
        return;
      }
      if (regPassword.length < 6) {
        setFormError("Please choose a password of at least 6 characters.");
        return;
      }
    }
    await onRegister({
      authMethod: "email",
      email: regEmail.trim(),
      password: regPassword,
      role,
      displayName: (displayName || user?.displayName || "").trim(),
      city,
      locality,
      phone: phone.trim(),
      partnerBusinessName: partnerBusinessName.trim(),
      partnerCuisines: partnerCuisines.trim() || "Indian, Multi-Cuisine",
      claimedRestaurantId: role === "restaurant" && restaurantMode === "claim" ? claimedRestaurantId : "",
      vehicleType
    });
  };
  const handleGoogleRegister = async () => {
    setFormError(null);
    onClearAuthError();
    const commonErr = validateRegistrationCommon();
    if (commonErr) {
      setFormError(commonErr);
      return;
    }
    await onRegister({
      authMethod: "google",
      email: "",
      password: "",
      role,
      displayName: (displayName || user?.displayName || "").trim(),
      city,
      locality,
      phone: phone.trim(),
      partnerBusinessName: partnerBusinessName.trim(),
      partnerCuisines: partnerCuisines.trim() || "Indian, Multi-Cuisine",
      claimedRestaurantId: role === "restaurant" && restaurantMode === "claim" ? claimedRestaurantId : "",
      vehicleType
    });
  };
  const handleContactSubmit = async (e) => {
    e.preventDefault();
    setContactError(null);
    const cleanName = contactName.trim();
    const cleanEmail = contactEmail.trim().toLowerCase();
    const cleanMsg = contactMessage.trim();
    if (cleanName.length < 2) {
      setContactError("Please enter your full name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setContactError("Please enter a valid email address.");
      return;
    }
    if (cleanMsg.length < 10) {
      setContactError("Please write a brief message (at least 10 characters).");
      return;
    }
    setContactBusy(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          topic: contactTopic,
          message: cleanMsg
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to send your message right now.");
      }
      setContactSubmittedId(String(data.ticketId || "received"));
      setContactName("");
      setContactEmail("");
      setContactMessage("");
    } catch (err) {
      setContactError(err instanceof Error ? err.message : "Unable to send your message right now.");
    } finally {
      setContactBusy(false);
    }
  };
  return <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-[#0F1115] text-[#1C1C1C] dark:text-neutral-100 transition-colors">
      {
    /* Strict 3-Zone Top Bar */
  }
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#17191E]/95 backdrop-blur-sm border-b border-neutral-200/80 dark:border-neutral-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
    href="#top"
    className="font-display text-2xl font-extrabold italic tracking-tight text-brand whitespace-nowrap shrink-0"
  >
            cravix
          </a>

          <nav
    className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600 dark:text-neutral-400"
    aria-label="Landing"
  >
            <a
    href="#cities"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
  >
              Indian Cities
            </a>
            <a
    href="#cuisines"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
  >
              Cuisines
            </a>
            <a
    href="#roles"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
  >
              Partner Roles
            </a>
            <a
    href="#workflow"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
  >
              How It Works
            </a>
            <a
    href="#contact-faq"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
  >
              FAQ &amp; Contact
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
    type="button"
    onClick={onToggleTheme}
    aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    aria-pressed={theme === "dark"}
    title={theme === "dark" ? "Light mode" : "Dark mode"}
    className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
  >
              {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? <button
    type="button"
    onClick={onSignOut}
    className="px-4 py-2 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
  >
                Sign Out
              </button> : <button
    type="button"
    onClick={() => openModal("login")}
    className="px-4 py-2 text-xs font-semibold text-white bg-brand hover:bg-brand-dark rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
  >
                Login / Register
              </button>}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {
    /* SECTION 1: Hero Showcase with Primary Login & Register Actions */
  }
        <section className="relative bg-[#141414] overflow-hidden">
          <div className="absolute inset-0">
            <FoodImage
    src={FOOD_IMAGES.heroFeast}
    alt="Authentic Indian feast spread with biryani, curries, and artisan breads"
    className="w-full h-full object-cover opacity-50"
  />
            <div className="absolute inset-0 bg-gradient-to-r from-black/88 via-black/70 to-black/35" />
          </div>

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
            <div className="max-w-3xl space-y-6">
              <p className="text-xs font-semibold text-white/80 tracking-wide">
                All 28 States &amp; 8 Union Territories · {CITIES_CONFIG.length} Districts &amp; Hubs · 450+ Partner Kitchens · Dishes from ₹49
              </p>
              <h1
    className="font-display font-extrabold text-white leading-[1.08] tracking-tight"
    style={{ fontSize: "clamp(2.25rem, 4vw, 3.75rem)", textWrap: "balance" }}
  >
                Fresh Indian kitchens, delivered live to your doorstep.
              </h1>
              <p className="text-base sm:text-lg text-white/85 max-w-2xl leading-relaxed">
                Register on Cravix as a Customer, Restaurant Partner, or Delivery Partner—or log in to open your dedicated home dashboard.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
    type="button"
    onClick={() => openModal("register")}
    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
  >
                  Register New Account
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
    type="button"
    onClick={() => openModal("login")}
    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white dark:bg-[#17191E] hover:bg-neutral-100 dark:hover:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-transparent dark:border-neutral-700 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
  >
                  <LogIn className="w-4 h-4 text-brand" />
                  Login to Dashboard
                </button>
              </div>
            </div>
          </div>
        </section>

        {
    /* SECTION 2: All 28 States & 8 Union Territories Coverage */
  }
        <section id="cities" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                Now Delivering Across All 28 States &amp; 8 Union Territories
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                5+ kitchens in every hub serving Double Cheese, Onion &amp; Mushroom Pizzas, Biryani, North Indian, Dosa, Burgers, Momos, Sushi &amp; Desserts.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
    type="text"
    value={cityFilterQuery}
    onChange={(e) => setCityFilterQuery(e.target.value)}
    placeholder="Search state, district, city, or village..."
    className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-brand"
  />
              </div>
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                {CITIES_CONFIG.length} hubs ·{" "}
                {CITIES_CONFIG.reduce((sum, c) => sum + c.localities.length, 0)} towns &amp; villages
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredCityCards.map((cityItem) => <button
    key={cityItem.city}
    type="button"
    onClick={() => openModal("register", "customer", cityItem.city)}
    className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-brand dark:hover:border-brand text-left transition-colors group cursor-pointer space-y-2"
  >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 group-hover:text-brand transition-colors truncate">
                      {cityItem.city}
                    </span>
                    <span className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                      {cityItem.state}
                    </span>
                  </div>
                  <MapPin className="w-4 h-4 text-brand shrink-0 mt-1" />
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-1">
                  {cityItem.tagline}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-500 truncate tabular-nums">
                  {cityItem.localities.map((l) => l.name).join(" \xB7 ")}
                </p>
              </button>)}
          </div>

          {!cityFilterQuery.trim() && <div className="flex justify-center pt-1">
              <button
    type="button"
    onClick={() => setShowAllStates((prev) => !prev)}
    className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] hover:border-brand text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 transition-colors cursor-pointer"
  >
                {showAllStates ? "Show Featured Cities (12)" : `View All ${CITIES_CONFIG.length} Districts & Hubs Across India`}
              </button>
            </div>}
        </section>

        {
    /* SECTION 3: Role-Based Registration Options */
  }
        <section
    id="roles"
    className="bg-white dark:bg-[#14161B] border-y border-neutral-200/80 dark:border-neutral-800 py-14 transition-colors"
  >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                Three Public Roles, One Connected Platform
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Choose how you want to join Cravix. Every account opens its own tailored home dashboard right after sign-in.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {ROLE_OPTIONS.map((item) => {
    const Icon = item.icon;
    return <div
      key={item.id}
      className="p-6 rounded-2xl bg-[#FAFAFA] dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between gap-5"
    >
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-brand">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                          {item.title}
                        </h3>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <button
      type="button"
      onClick={() => openModal("register", item.id)}
      className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#1F2229] border border-neutral-300 dark:border-neutral-700 hover:border-brand dark:hover:border-brand hover:text-brand text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 transition-colors cursor-pointer"
    >
                      Register as {item.title}
                    </button>
                  </div>;
  })}
            </div>
          </div>
        </section>

        {
    /* SECTION 4: Signature Dishes Preview */
  }
        <section id="cuisines" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                Signature Dishes Ready to Order
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                From Hyderabadi dum biryani and Delhi butter chicken to Malabar dosa and artisan pizzas.
              </p>
            </div>
            <button
    type="button"
    onClick={() => openModal("register", "customer")}
    className="text-xs font-bold text-brand hover:underline whitespace-nowrap shrink-0 cursor-pointer"
  >
              Create Customer Account →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {CUISINE_CATEGORIES.slice(1, 7).map((cat) => <div
    key={cat.id}
    className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden"
  >
                <div className="aspect-[4/3] bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <FoodImage
    src={cat.imageUrl}
    alt={cat.label}
    className="w-full h-full object-cover"
  />
                </div>
                <div className="p-3">
                  <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                    {cat.label}
                  </div>
                </div>
              </div>)}
          </div>
        </section>

        {
    /* SECTION 5: How It Works */
  }
        <section id="workflow" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14">
          <div className="p-7 sm:p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <div className="text-xs font-bold text-brand tabular-nums">01. Register Your Role</div>
              <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                Create your account &amp; choose your workspace
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Customers, Restaurant Partners, and Delivery Riders each receive dedicated tools right upon sign-up.
              </p>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold text-brand tabular-nums">02. Live Order Flow</div>
              <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                Real-time order sync from kitchen to doorstep
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Kitchens confirm &amp; cook, delivery partners claim pickups with live map routes, and customers track every step.
              </p>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold text-brand tabular-nums">03. Rate &amp; Re-order</div>
              <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                Built-in order history, reviews &amp; saved places
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Leave 1–5 star ratings and short reviews on delivered orders or re-order your favorite meal in a single tap.
              </p>
            </div>
          </div>
        </section>

        {
    /* SECTION 6: FAQ & Contact Us */
  }
        <section
    id="contact-faq"
    className="bg-white dark:bg-[#14161B] border-t border-neutral-200/80 dark:border-neutral-800 py-14 transition-colors"
  >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left: FAQ */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <h2
    className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100"
    style={{ textWrap: "balance" }}
  >
                    Frequently Asked Questions
                  </h2>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    Quick answers about ordering, restaurant partnerships, and delivery fleet onboarding.
                  </p>
                </div>

                <div
    className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 self-start sm:self-auto shrink-0"
    role="tablist"
    aria-label="Filter FAQ by topic"
  >
                  {["All", "Ordering", "Restaurants", "Delivery"].map((cat) => <button
    key={cat}
    type="button"
    role="tab"
    aria-selected={faqCategory === cat}
    onClick={() => {
      setFaqCategory(cat);
      const firstMatch = cat === "All" ? LANDING_FAQS[0] : LANDING_FAQS.find((f) => f.category === cat);
      if (firstMatch) setOpenFaqId(firstMatch.id);
    }}
    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${faqCategory === cat ? "bg-white dark:bg-[#252830] text-[#1C1C1C] dark:text-neutral-100 shadow-xs" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
                      {cat}
                    </button>)}
                </div>
              </div>

              <div className="rounded-2xl bg-[#FAFAFA] dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-800">
                {visibleFaqs.map((faq) => {
    const isOpen = openFaqId === faq.id;
    return <div key={faq.id} className="px-5 py-4 sm:px-6">
                      <button
      type="button"
      aria-expanded={isOpen}
      onClick={() => setOpenFaqId((prev) => prev === faq.id ? "" : faq.id)}
      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer py-1"
    >
                        <div className="space-y-1 min-w-0">
                          <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                            {faq.category}
                          </span>
                          <span className="block text-sm sm:text-base font-bold text-[#1C1C1C] dark:text-neutral-100 leading-snug">
                            {faq.question}
                          </span>
                        </div>
                        <ChevronDown
      className={`w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0 transition-transform duration-150 ${isOpen ? "rotate-180 text-brand" : ""}`}
    />
                      </button>
                      {isOpen && <p className="mt-2.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed pr-6">
                          {faq.answer}
                        </p>}
                    </div>;
  })}
              </div>
            </div>

            {/* Right: Contact Us */}
            <div className="lg:col-span-5 p-6 sm:p-7 rounded-2xl bg-[#FAFAFA] dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5">
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Contact Us
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Need help with an order, kitchen listing, or delivery registration? Send a message directly to the Cravix support team.
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-brand" />
                    support@cravix.in
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand" />
                    Daily, 8:00 AM – 11:30 PM IST
                  </span>
                </div>
              </div>

              {contactSubmittedId ? <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="flex items-start gap-2.5 text-[#24963F]">
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                        Message received by Cravix Support
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                        Reference ID:{" "}
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          #{contactSubmittedId.slice(-6).toUpperCase()}
                        </span>
                        . Our team will respond to your email shortly.
                      </p>
                    </div>
                  </div>
                  <button
    type="button"
    onClick={() => setContactSubmittedId("")}
    className="px-4 py-2 rounded-lg bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 hover:border-brand transition-colors cursor-pointer"
  >
                    Send Another Message
                  </button>
                </div> : <form onSubmit={handleContactSubmit} className="space-y-4">
                  {contactError && <div
    role="alert"
    className="p-3 rounded-xl bg-brand/10 border border-brand/25 text-xs font-semibold text-brand"
  >
                      {contactError}
                    </div>}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label htmlFor="landing-contact-name" className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Full Name
                      </label>
                      <input
    id="landing-contact-name"
    type="text"
    required
    maxLength={100}
    value={contactName}
    onChange={(e) => setContactName(e.target.value)}
    placeholder="Your name"
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="landing-contact-email" className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Email Address
                      </label>
                      <input
    id="landing-contact-email"
    type="email"
    required
    maxLength={150}
    value={contactEmail}
    onChange={(e) => setContactEmail(e.target.value)}
    placeholder="you@example.com"
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="landing-contact-topic" className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                      Topic
                    </label>
                    <select
    id="landing-contact-topic"
    value={contactTopic}
    onChange={(e) => setContactTopic(e.target.value)}
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  >
                      <option value="General Inquiry">General Inquiry</option>
                      <option value="Customer Order Help">Customer Order Help</option>
                      <option value="Restaurant Onboarding">Restaurant Onboarding</option>
                      <option value="Delivery Partner Support">Delivery Partner Support</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="landing-contact-message" className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                      Message
                    </label>
                    <textarea
    id="landing-contact-message"
    required
    rows={3}
    maxLength={1200}
    value={contactMessage}
    onChange={(e) => setContactMessage(e.target.value)}
    placeholder="Tell us how we can help..."
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand resize-y"
  />
                  </div>

                  <button
    type="submit"
    disabled={contactBusy}
    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
  >
                    <Send className="w-4 h-4" />
                    {contactBusy ? "Sending Message..." : "Send Message"}
                  </button>
                </form>}
            </div>
          </div>
        </section>
      </main>

      {
    /* Clean Footer */
  }
      <footer className="bg-white dark:bg-[#17191E] border-t border-neutral-200 dark:border-neutral-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="font-display text-xl font-extrabold italic text-brand">
              cravix
            </span>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Multi-city Indian food delivery, kitchen management, and live route tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
            <a
    href="#contact-faq"
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 whitespace-nowrap"
  >
              FAQ &amp; Contact
            </a>
            <button
    type="button"
    onClick={() => openModal("login")}
    className="hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
              Login
            </button>
            <button
    type="button"
    onClick={() => openModal("register")}
    className="hover:text-brand cursor-pointer"
  >
              Register
            </button>
          </div>
        </div>
      </footer>

      {
    /* Login & Role Registration Modal */
  }
      {showAuthModal && <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto"
    role="dialog"
    aria-modal="true"
    aria-label="Cravix Login and Registration"
  >
          <div className="w-full max-w-2xl bg-white dark:bg-[#17191E] rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden my-auto">
            {
    /* Modal Header */
  }
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                  {needsRegistration ? "Complete Your Cravix Registration" : authTab === "register" ? "Create Your Cravix Account" : "Login to Cravix"}
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {needsRegistration ? `Signed in as ${user?.email || user?.displayName} \u2014 choose your role to open your dashboard` : "Choose Login for existing accounts or Register as a Customer, Restaurant, or Rider"}
                </p>
              </div>
              {!needsRegistration && <button
    type="button"
    onClick={() => setModalOpen(false)}
    aria-label="Close modal"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
                  <X className="w-5 h-5" />
                </button>}
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              {
    /* Mode Switcher */
  }
              {!needsRegistration && <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 dark:bg-[#1F2229] rounded-xl border border-neutral-200/70 dark:border-neutral-800">
                  <button
    type="button"
    onClick={() => {
      setAuthTab("register");
      setFormError(null);
      onClearAuthError();
    }}
    className={`py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${authTab === "register" ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
                    Register (Choose Role)
                  </button>
                  <button
    type="button"
    onClick={() => {
      setAuthTab("login");
      setFormError(null);
      onClearAuthError();
    }}
    className={`py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${authTab === "login" ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
                    Login (Existing / Admin)
                  </button>
                </div>}

              {(authError || formError) && (!formError && authProviderNeedsSetup ? <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 space-y-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        Email/Password provider is not enabled yet in Firebase Console
                      </p>
                      <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                        Project <span className="font-mono font-semibold">{FIREBASE_PROJECT_ID}</span> currently has only Google Sign-In enabled. Enable <strong>Email/Password</strong> under Authentication → Sign-in method, or sign in immediately with Google below.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
    type="button"
    disabled={authBusy}
    onClick={authTab === "login" ? onGoogleLogin : handleGoogleRegister}
    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
  >
                        {authTab === "login" ? "Continue with Google Instead" : "Register with Google Now"}
                      </button>
                      <a
    href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#17191E] border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
  >
                        Open Firebase Auth Providers
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div> : <div className="p-3.5 rounded-xl bg-brand/10 border border-brand/25 text-xs font-semibold text-brand">
                    {formError || authError}
                  </div>)}

              {authTab === "login" && !needsRegistration ? <div className="space-y-5">
                  <form onSubmit={handleEmailLoginSubmit} className="space-y-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Email Address
                      </label>
                      <input
    type="email"
    required
    autoComplete="email"
    value={loginEmail}
    onChange={(e) => setLoginEmail(e.target.value)}
    placeholder="you@example.com"
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Password
                      </label>
                      <div className="relative">
                        <input
    type={showLoginPassword ? "text" : "password"}
    required
    autoComplete="current-password"
    value={loginPassword}
    onChange={(e) => setLoginPassword(e.target.value)}
    placeholder="Enter your password"
    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                        <button
    type="button"
    onClick={() => setShowLoginPassword((s) => !s)}
    aria-label={showLoginPassword ? "Hide password" : "Show password"}
    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
  >
                          {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
    type="submit"
    disabled={authBusy}
    className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
  >
                      <LogIn className="w-4 h-4" />
                      {authBusy ? "Logging in..." : "Login to Dashboard"}
                    </button>
                  </form>

                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
                    <span className="px-3 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                      or quick sign-in
                    </span>
                    <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
                  </div>

                  <button
    type="button"
    disabled={authBusy}
    onClick={onGoogleLogin}
    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-60 text-[#1C1C1C] dark:text-neutral-100 text-xs font-semibold cursor-pointer"
  >
                    Continue with Google (Existing / Admin)
                  </button>
                </div> : <form onSubmit={handleRegisterSubmit} className="space-y-5">
                  {
    /* Role Selector (Public roles only) */
  }
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Select Account Role
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {ROLE_OPTIONS.map((opt) => {
    const Icon = opt.icon;
    const selected = role === opt.id;
    return <button
      key={opt.id}
      type="button"
      onClick={() => {
        setRole(opt.id);
        setFormError(null);
        onClearAuthError();
      }}
      className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col gap-2.5 cursor-pointer ${selected ? "border-brand bg-brand/5 dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1F2229] hover:border-neutral-300 dark:hover:border-neutral-700"}`}
    >
                            <div className="flex items-center justify-between gap-2">
                              <div
      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${selected ? "bg-brand text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"}`}
    >
                                <Icon className="w-4 h-4" />
                              </div>
                              {selected && <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                                {opt.title}
                              </div>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug">
                                {opt.subtitle}
                              </p>
                            </div>
                          </button>;
  })}
                    </div>
                  </div>

                  {
    /* Email & Password (Simple registration without verification) */
  }
                  {!needsRegistration && !user && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                          Email Address
                        </label>
                        <input
    type="email"
    required
    autoComplete="email"
    value={regEmail}
    onChange={(e) => setRegEmail(e.target.value)}
    placeholder="you@example.com"
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                          Password (min 6 characters)
                        </label>
                        <div className="relative">
                          <input
    type={showRegPassword ? "text" : "password"}
    required
    minLength={6}
    autoComplete="new-password"
    value={regPassword}
    onChange={(e) => setRegPassword(e.target.value)}
    placeholder="Create password"
    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                          <button
    type="button"
    onClick={() => setShowRegPassword((s) => !s)}
    aria-label={showRegPassword ? "Hide password" : "Show password"}
    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
  >
                            {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>}

                  {
    /* Common Fields */
  }
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Full Name
                      </label>
                      <input
    type="text"
    required
    maxLength={100}
    value={displayName}
    onChange={(e) => setDisplayName(e.target.value)}
    placeholder={user?.displayName || "e.g., Aarav Sharma"}
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Phone Number {role === "delivery_partner" ? "(Required)" : "(Optional)"}
                      </label>
                      <input
    type="tel"
    maxLength={20}
    value={phone}
    onChange={(e) => setPhone(e.target.value)}
    placeholder="e.g., +91 98765 43210"
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>
                  </div>

                  {
    /* Indian City & Locality */
  }
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        District / City (India)
                      </label>
                      <select
    value={city}
    onChange={(e) => handleCityChange(e.target.value)}
    className="w-full px-3 py-2.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
  >
                        {CITIES_CONFIG.map((c) => <option key={c.city} value={c.city}>
                            {c.city} ({c.state})
                          </option>)}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Town / Village / Locality
                      </label>
                      <select
    value={locality}
    onChange={(e) => setLocality(e.target.value)}
    className="w-full px-3 py-2.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
  >
                        {cityLocalities.map((l) => <option key={l.name} value={l.name}>
                            {l.name}
                          </option>)}
                      </select>
                    </div>
                  </div>

                  {
    /* Role-specific fields */
  }
                  {role === "restaurant" && <div className="space-y-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800">
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700">
                        <button
    type="button"
    onClick={() => {
      setRestaurantMode("new");
      setClaimedRestaurantId("");
    }}
    className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${restaurantMode === "new" ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-400"}`}
  >
                          Register New Kitchen
                        </button>
                        <button
    type="button"
    onClick={() => setRestaurantMode("claim")}
    className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${restaurantMode === "claim" ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-400"}`}
  >
                          Claim Existing Restaurant
                        </button>
                      </div>

                      {restaurantMode === "claim" && <div className="space-y-1">
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                            Select Existing Unclaimed Restaurant ({unclaimedRestaurants.length})
                          </label>
                          <select
    value={claimedRestaurantId}
    onChange={(e) => handleSelectClaimRestaurant(e.target.value)}
    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  >
                            <option value="">Choose a listed Cravix restaurant...</option>
                            {unclaimedRestaurants.map((rest) => <option key={rest.id} value={rest.id}>
                                {rest.name} — {rest.locality}, {rest.city}
                              </option>)}
                          </select>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            You will log in with your own email &amp; password and manage only this restaurant after Admin approval.
                          </p>
                        </div>}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                            Restaurant / Kitchen Name
                          </label>
                          <input
    type="text"
    required
    maxLength={100}
    value={partnerBusinessName}
    onChange={(e) => setPartnerBusinessName(e.target.value)}
    placeholder="e.g., Royal Tandoor Kitchen"
    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                            Primary Cuisines
                          </label>
                          <input
    type="text"
    maxLength={140}
    value={partnerCuisines}
    onChange={(e) => setPartnerCuisines(e.target.value)}
    placeholder="e.g., North Indian, Biryani, Chinese"
    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                        </div>
                      </div>
                    </div>}

                  {role === "delivery_partner" && <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 space-y-1">
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Delivery Vehicle
                      </label>
                      <select
    value={vehicleType}
    onChange={(e) => setVehicleType(e.target.value)}
    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  >
                        <option value="Motorcycle / Scooter">Motorcycle / Scooter</option>
                        <option value="Electric Two-Wheeler">Electric Two-Wheeler</option>
                        <option value="Bicycle">Bicycle</option>
                      </select>
                    </div>}

                  {(role === "restaurant" || role === "delivery_partner") && <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                      <div className="font-bold">Admin Approval Required</div>
                      <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                        Every Restaurant Partner and Delivery Partner registration is reviewed by Cravix Admin. Your partner dashboard unlocks after Admin approval.
                      </p>
                    </div>}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    {needsRegistration ? <button
    type="button"
    onClick={onSignOut}
    disabled={authBusy}
    className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer text-left"
  >
                        Use a different account
                      </button> : <button
    type="button"
    onClick={handleGoogleRegister}
    disabled={authBusy}
    className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-60 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
                        Or register with Google
                      </button>}

                    <button
    type="submit"
    disabled={authBusy}
    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
  >
                      <ChefHat className="w-4 h-4" />
                      {authBusy ? "Submitting..." : role === "restaurant" || role === "delivery_partner" ? "Submit for Admin Approval" : needsRegistration ? "Complete Registration & Open Dashboard" : "Register & Open Dashboard"}
                    </button>
                  </div>
                </form>}
            </div>
          </div>
        </div>}
    </div>;
};
export {
  LandingPage
};
