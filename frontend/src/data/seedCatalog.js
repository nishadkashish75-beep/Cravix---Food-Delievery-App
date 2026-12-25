const FOOD_IMAGES = {
  heroFeast: "/src/assets/images/hero_feast_spread_1794810336301.jpg",
  biryani: "/src/assets/images/dish_hyderabadi_biryani_1794810336811.jpg",
  muttonBiryani: "/src/assets/images/mutton_biryani_1795106650500.jpg",
  vegBiryani: "/src/assets/images/veg_biryani_1795106649771.jpg",
  paneerBiryani: "/src/assets/images/paneer_biryani_1795106649471.jpg",
  butterChicken: "/src/assets/images/dish_butter_chicken_1794810337432.jpg",
  paneerButterMasala: "/src/assets/images/paneer_butter_masala_1795106650124.jpg",
  dalMakhani: "/src/assets/images/dal_makhani_1795106649592.jpg",
  amritsariKulcha: "/src/assets/images/amritsari_kulcha_1795106649892.jpg",
  kadhaiPaneer: "/src/assets/images/kadhai_paneer_1795106650029.jpg",
  pizza: "/src/assets/images/dish_neapolitan_pizza_1794810337160.jpg",
  onionPizza: "/src/assets/images/onion_pizza_1795106649658.jpg",
  mushroomPizza: "/src/assets/images/mushroom_pizza_1795106649053.jpg",
  farmhousePizza: "/src/assets/images/farmhouse_pizza_1795106649242.jpg",
  paneerPizza: "/src/assets/images/paneer_pizza_1795106649789.jpg",
  chickenPizza: "/src/assets/images/chicken_pizza_1795106650204.jpg",
  dosa: "/src/assets/images/dish_masala_dosa_1794810337786.jpg",
  onionRavaDosa: "/src/assets/images/onion_rava_dosa_1795106649923.jpg",
  cheeseDosa: "/src/assets/images/cheese_dosa_1795106650620.jpg",
  idliVada: "/src/assets/images/idli_vada_1795106650190.jpg",
  burger: "/src/assets/images/dish_gourmet_burger_1794810338104.jpg",
  vegMushroomBurger: "/src/assets/images/veg_mushroom_burger_1795106650879.jpg",
  alooTikkiBurger: "/src/assets/images/aloo_tikki_burger_1795106649384.jpg",
  paneerBurger: "/src/assets/images/paneer_burger_1795106649903.jpg",
  chickenBurger: "/src/assets/images/chicken_burger_1795106649167.jpg",
  noodles: "/src/assets/images/dish_hakka_noodles_1794810337898.jpg",
  schezwanNoodles: "/src/assets/images/schezwan_noodles_1795106649333.jpg",
  vegManchurian: "/src/assets/images/veg_manchurian_1795106649957.jpg",
  vegMomos: "/src/assets/images/veg_momos_1795106649214.jpg",
  chilliChicken: "/src/assets/images/chilli_chicken_1795106649964.jpg",
  paneerTikka: "/src/assets/images/dish_paneer_tikka_1794810338582.jpg",
  seekhKebab: "/src/assets/images/seekh_kebab_1795106649243.jpg",
  tandooriChicken: "/src/assets/images/tandoori_chicken_1795106650931.jpg",
  sushi: "/src/assets/images/dish_sushi_platter_1794810338796.jpg",
  vegSushi: "/src/assets/images/veg_sushi_1795106650209.jpg",
  tunaNigiri: "/src/assets/images/tuna_nigiri_1795106650576.jpg",
  gulabJamun: "/src/assets/images/dish_gulab_jamun_1794810338925.jpg",
  kesarRasmalai: "/src/assets/images/kesar_rasmalai_1795106649812.jpg",
  fudgeBrownie: "/src/assets/images/fudge_brownie_1795106651474.jpg",
  matkaKulfi: "/src/assets/images/matka_kulfi_1795106650781.jpg",
  coldCoffee: "/src/assets/images/dish_cold_coffee_1794810339678.jpg",
  filterKaapi: "/src/assets/images/filter_kaapi_1795106650952.jpg",
  hazelnutCoffee: "/src/assets/images/hazelnut_coffee_1795106649051.jpg",
  mochaFrappe: "/src/assets/images/mocha_frappe_1795106651563.jpg",
  sweetLassi: "/src/assets/images/sweet_lassi_1795106649208.jpg",
  thali: "/src/assets/images/dish_thali_platter_1794810339120.jpg",
  southTiffinThali: "/src/assets/images/south_tiffin_thali_1795106649427.jpg",
  rajmaChawal: "/src/assets/images/rajma_chawal_1795106650357.jpg"
};
const VALID_FOOD_IMAGE_SET = new Set(Object.values(FOOD_IMAGES));
const LEGACY_GENERIC_FOOD_IMAGE_SET = /* @__PURE__ */ new Set([
  FOOD_IMAGES.biryani,
  FOOD_IMAGES.butterChicken,
  FOOD_IMAGES.pizza,
  FOOD_IMAGES.dosa,
  FOOD_IMAGES.burger,
  FOOD_IMAGES.noodles,
  FOOD_IMAGES.paneerTikka,
  FOOD_IMAGES.sushi,
  FOOD_IMAGES.gulabJamun,
  FOOD_IMAGES.coldCoffee,
  FOOD_IMAGES.thali
]);
function resolveFoodImageUrl(rawUrl, hint = "") {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (trimmed && (VALID_FOOD_IMAGE_SET.has(trimmed) || trimmed.startsWith("data:image/"))) {
    return trimmed;
  }
  const combined = `${trimmed} ${hint}`.toLowerCase();
  if (combined.includes("pizza") || combined.includes("margherita") || combined.includes("neapolitan") || combined.includes("forno") || combined.includes("sourdough") || combined.includes("farmhouse")) {
    if (combined.includes("paneer")) return FOOD_IMAGES.paneerPizza;
    if (combined.includes("chicken") || combined.includes("peri-peri")) return FOOD_IMAGES.chickenPizza;
    if (combined.includes("farmhouse") || combined.includes("overload")) return FOOD_IMAGES.farmhousePizza;
    if (combined.includes("mushroom")) return FOOD_IMAGES.mushroomPizza;
    if (combined.includes("onion")) return FOOD_IMAGES.onionPizza;
    return FOOD_IMAGES.pizza;
  }
  if (combined.includes("burger") || combined.includes("smash") || combined.includes("brioche") || combined.includes("tikki")) {
    if (combined.includes("aloo")) return FOOD_IMAGES.alooTikkiBurger;
    if (combined.includes("paneer")) return FOOD_IMAGES.paneerBurger;
    if (combined.includes("mushroom") || combined.includes("veg burger")) return FOOD_IMAGES.vegMushroomBurger;
    if (combined.includes("chicken")) return FOOD_IMAGES.chickenBurger;
    return FOOD_IMAGES.burger;
  }
  if (combined.includes("biryani") || combined.includes("pulao") || combined.includes("dum") || combined.includes("awadhi") || combined.includes("bawarchi") || combined.includes("thalassery") || combined.includes("ambur")) {
    if (combined.includes("mutton") || combined.includes("goat")) return FOOD_IMAGES.muttonBiryani;
    if (combined.includes("paneer")) return FOOD_IMAGES.paneerBiryani;
    if (combined.includes("subz") || combined.includes("veg")) return FOOD_IMAGES.vegBiryani;
    return FOOD_IMAGES.biryani;
  }
  if (combined.includes("idli") || combined.includes("vada")) {
    return FOOD_IMAGES.idliVada;
  }
  if (combined.includes("dosa") || combined.includes("uttapam") || combined.includes("dakshin") || combined.includes("mylapore") || combined.includes("malabar") || combined.includes("south indian")) {
    if (combined.includes("onion") || combined.includes("rava")) return FOOD_IMAGES.onionRavaDosa;
    if (combined.includes("cheese") || combined.includes("paneer")) return FOOD_IMAGES.cheeseDosa;
    return FOOD_IMAGES.dosa;
  }
  if (combined.includes("momo")) return FOOD_IMAGES.vegMomos;
  if (combined.includes("manchurian")) return FOOD_IMAGES.vegManchurian;
  if (combined.includes("chilli chicken")) return FOOD_IMAGES.chilliChicken;
  if (combined.includes("schezwan")) return FOOD_IMAGES.schezwanNoodles;
  if (combined.includes("noodle") || combined.includes("hakka") || combined.includes("wok") || combined.includes("fried rice") || combined.includes("chinese")) {
    return FOOD_IMAGES.noodles;
  }
  if (combined.includes("tuna") || combined.includes("nigiri")) return FOOD_IMAGES.tunaNigiri;
  if ((combined.includes("tempura") || combined.includes("veg") || combined.includes("cream cheese")) && (combined.includes("sushi") || combined.includes("maki"))) {
    return FOOD_IMAGES.vegSushi;
  }
  if (combined.includes("sushi") || combined.includes("maki") || combined.includes("uramaki") || combined.includes("tempura") || combined.includes("kuro") || combined.includes("nori")) {
    return FOOD_IMAGES.sushi;
  }
  if (combined.includes("rajma")) return FOOD_IMAGES.rajmaChawal;
  if (combined.includes("tiffin") || combined.includes("sambar") || combined.includes("rasam") || combined.includes("poori")) {
    return FOOD_IMAGES.southTiffinThali;
  }
  if (combined.includes("thali")) return FOOD_IMAGES.thali;
  if (combined.includes("kulcha")) return FOOD_IMAGES.amritsariKulcha;
  if (combined.includes("dal makhani")) return FOOD_IMAGES.dalMakhani;
  if (combined.includes("kadhai paneer")) return FOOD_IMAGES.kadhaiPaneer;
  if (combined.includes("paneer butter")) return FOOD_IMAGES.paneerButterMasala;
  if (combined.includes("seekh") || combined.includes("kebab")) return FOOD_IMAGES.seekhKebab;
  if (combined.includes("tandoori chicken")) return FOOD_IMAGES.tandooriChicken;
  if (combined.includes("butter chicken") || combined.includes("butter_chicken") || combined.includes("makhani") || combined.includes("curry") || combined.includes("dhaba") || combined.includes("rogan") || combined.includes("naan")) {
    return FOOD_IMAGES.butterChicken;
  }
  if (combined.includes("paneer") || combined.includes("tikka") || combined.includes("tandoor") || combined.includes("banyan")) {
    return FOOD_IMAGES.paneerTikka;
  }
  if (combined.includes("lassi")) return FOOD_IMAGES.sweetLassi;
  if (combined.includes("kaapi") || combined.includes("filter")) return FOOD_IMAGES.filterKaapi;
  if (combined.includes("hazelnut")) return FOOD_IMAGES.hazelnutCoffee;
  if (combined.includes("mocha") || combined.includes("frappe")) return FOOD_IMAGES.mochaFrappe;
  if (combined.includes("coffee") || combined.includes("cappuccino") || combined.includes("brew") || combined.includes("croissant") || combined.includes("cafe")) {
    return FOOD_IMAGES.coldCoffee;
  }
  if (combined.includes("rasmalai")) return FOOD_IMAGES.kesarRasmalai;
  if (combined.includes("brownie") || combined.includes("fudge") || combined.includes("chocolate")) {
    return FOOD_IMAGES.fudgeBrownie;
  }
  if (combined.includes("kulfi")) return FOOD_IMAGES.matkaKulfi;
  if (combined.includes("gulab") || combined.includes("jamun") || combined.includes("dessert") || combined.includes("kesar") || combined.includes("sweet")) {
    return FOOD_IMAGES.gulabJamun;
  }
  if (combined.includes("hero") || combined.includes("feast")) {
    return FOOD_IMAGES.heroFeast;
  }
  return FOOD_IMAGES.thali;
}
const IMAGE_GALLERY_OPTIONS = [
  { label: "Double Cheese Margherita Pizza", url: FOOD_IMAGES.pizza },
  { label: "Caramelized Onion Pizza", url: FOOD_IMAGES.onionPizza },
  { label: "Wild Mushroom Garlic Pizza", url: FOOD_IMAGES.mushroomPizza },
  { label: "Farmhouse Veggie Pizza", url: FOOD_IMAGES.farmhousePizza },
  { label: "Tandoori Paneer Pizza", url: FOOD_IMAGES.paneerPizza },
  { label: "Peri-Peri Chicken Pizza", url: FOOD_IMAGES.chickenPizza },
  { label: "Hyderabadi Chicken Biryani", url: FOOD_IMAGES.biryani },
  { label: "Zafrani Mutton Biryani", url: FOOD_IMAGES.muttonBiryani },
  { label: "Subz Veg Dum Biryani", url: FOOD_IMAGES.vegBiryani },
  { label: "Paneer Tikka Biryani", url: FOOD_IMAGES.paneerBiryani },
  { label: "Butter Chicken & Garlic Naan", url: FOOD_IMAGES.butterChicken },
  { label: "Paneer Butter Masala & Naan", url: FOOD_IMAGES.paneerButterMasala },
  { label: "Slow-Cooked Dal Makhani", url: FOOD_IMAGES.dalMakhani },
  { label: "Amritsari Kulcha & Chole", url: FOOD_IMAGES.amritsariKulcha },
  { label: "Kadhai Paneer & Paratha", url: FOOD_IMAGES.kadhaiPaneer },
  { label: "Tandoori Paneer Tikka", url: FOOD_IMAGES.paneerTikka },
  { label: "Murgh Malai Seekh Kebab", url: FOOD_IMAGES.seekhKebab },
  { label: "Charcoal Tandoori Chicken", url: FOOD_IMAGES.tandooriChicken },
  { label: "Masala Dosa", url: FOOD_IMAGES.dosa },
  { label: "Crispy Onion Rava Dosa", url: FOOD_IMAGES.onionRavaDosa },
  { label: "Cheese & Paneer Dosa", url: FOOD_IMAGES.cheeseDosa },
  { label: "Idli & Medu Vada Combo", url: FOOD_IMAGES.idliVada },
  { label: "Truffle Double Smash Burger", url: FOOD_IMAGES.burger },
  { label: "Cheese & Mushroom Veg Burger", url: FOOD_IMAGES.vegMushroomBurger },
  { label: "Crispy Aloo Tikki Burger", url: FOOD_IMAGES.alooTikkiBurger },
  { label: "Tandoori Paneer Burger", url: FOOD_IMAGES.paneerBurger },
  { label: "Peri-Peri Chicken Burger", url: FOOD_IMAGES.chickenBurger },
  { label: "Chilli Garlic Noodles", url: FOOD_IMAGES.noodles },
  { label: "Schezwan Hakka Noodles", url: FOOD_IMAGES.schezwanNoodles },
  { label: "Veg Manchurian & Fried Rice", url: FOOD_IMAGES.vegManchurian },
  { label: "Steamed Himalayan Veg Momos", url: FOOD_IMAGES.vegMomos },
  { label: "Wok Chilli Chicken & Rice", url: FOOD_IMAGES.chilliChicken },
  { label: "Salmon & Avocado Sushi Platter", url: FOOD_IMAGES.sushi },
  { label: "Crispy Tempura Veg Sushi", url: FOOD_IMAGES.vegSushi },
  { label: "Spicy Tuna & Mushroom Nigiri", url: FOOD_IMAGES.tunaNigiri },
  { label: "Royal North Indian Thali", url: FOOD_IMAGES.thali },
  { label: "South Indian Tiffin Thali", url: FOOD_IMAGES.southTiffinThali },
  { label: "Pahadi Rajma Chawal Bowl", url: FOOD_IMAGES.rajmaChawal },
  { label: "Saffron Gulab Jamun", url: FOOD_IMAGES.gulabJamun },
  { label: "Royal Kesar Rasmalai", url: FOOD_IMAGES.kesarRasmalai },
  { label: "Hot Chocolate Fudge Brownie", url: FOOD_IMAGES.fudgeBrownie },
  { label: "Kesar Pista Matka Kulfi", url: FOOD_IMAGES.matkaKulfi },
  { label: "Belgian Iced Coffee & Croissant", url: FOOD_IMAGES.coldCoffee },
  { label: "Madras Filter Kaapi Frappe", url: FOOD_IMAGES.filterKaapi },
  { label: "Roasted Hazelnut Cold Coffee", url: FOOD_IMAGES.hazelnutCoffee },
  { label: "Cold Brew Mocha Frappe", url: FOOD_IMAGES.mochaFrappe },
  { label: "Chilled Sweet Malai Lassi", url: FOOD_IMAGES.sweetLassi }
];
const CUISINE_CATEGORIES = [
  { id: "all", label: "All Dishes", imageUrl: FOOD_IMAGES.thali },
  { id: "Biryani", label: "Biryani", imageUrl: FOOD_IMAGES.biryani },
  { id: "North Indian", label: "North Indian", imageUrl: FOOD_IMAGES.butterChicken },
  { id: "Pizza", label: "Pizza", imageUrl: FOOD_IMAGES.pizza },
  { id: "South Indian", label: "South Indian", imageUrl: FOOD_IMAGES.dosa },
  { id: "Burgers", label: "Burgers", imageUrl: FOOD_IMAGES.burger },
  { id: "Chinese", label: "Chinese", imageUrl: FOOD_IMAGES.noodles },
  { id: "Tandoor", label: "Tandoor", imageUrl: FOOD_IMAGES.paneerTikka },
  { id: "Sushi", label: "Sushi", imageUrl: FOOD_IMAGES.sushi },
  { id: "Desserts", label: "Desserts", imageUrl: FOOD_IMAGES.gulabJamun },
  { id: "Cafe", label: "Cafe", imageUrl: FOOD_IMAGES.coldCoffee }
];
const CITIES_CONFIG = [
  // =========================================================================
  // KARNATAKA
  // =========================================================================
  {
    city: "Bengaluru",
    state: "Karnataka",
    tagline: "Garden City Kitchens, Craft Cafes & Tech Hubs",
    localities: [
      { name: "Indiranagar", lat: 12.9784, lng: 77.6408 },
      { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
      { name: "HSR Layout", lat: 12.9121, lng: 77.6446 },
      { name: "Whitefield", lat: 12.9698, lng: 77.75 },
      { name: "Jayanagar", lat: 12.9308, lng: 77.5838 },
      { name: "Electronic City", lat: 12.8452, lng: 77.6602 },
      { name: "Yelahanka", lat: 13.1007, lng: 77.5963 },
      { name: "Devanahalli", lat: 13.2473, lng: 77.7132 }
    ]
  },
  {
    city: "Mysuru & Coorg",
    state: "Karnataka",
    tagline: "Palace City Tiffins & Kodagu Hill Estates",
    localities: [
      { name: "Gokulam, Mysuru", lat: 12.3266, lng: 76.6251 },
      { name: "Vijayanagar, Mysuru", lat: 12.3375, lng: 76.6122 },
      { name: "Nanjangud", lat: 12.1199, lng: 76.6801 },
      { name: "Madikeri, Coorg", lat: 12.4244, lng: 75.7382 },
      { name: "Kushalnagar", lat: 12.4567, lng: 75.9597 },
      { name: "Virajpet", lat: 12.1945, lng: 75.8041 }
    ]
  },
  {
    city: "Mangaluru & Udupi",
    state: "Karnataka",
    tagline: "Karavali Coastal Tiffins & Temple Town Kitchens",
    localities: [
      { name: "Hampankatta", lat: 12.8703, lng: 74.843 },
      { name: "Manipal", lat: 13.3525, lng: 74.7928 },
      { name: "Udupi Town", lat: 13.3409, lng: 74.7421 },
      { name: "Malpe", lat: 13.3474, lng: 74.7035 },
      { name: "Kundapura", lat: 13.6213, lng: 74.6897 },
      { name: "Dharmasthala", lat: 12.9562, lng: 75.3831 }
    ]
  },
  // =========================================================================
  // MAHARASHTRA
  // =========================================================================
  {
    city: "Mumbai",
    state: "Maharashtra",
    tagline: "Coastal Classics, Irani Cafes & Late-Night Grills",
    localities: [
      { name: "Bandra West", lat: 19.0596, lng: 72.8295 },
      { name: "Lower Parel", lat: 18.9982, lng: 72.8272 },
      { name: "Andheri West", lat: 19.1363, lng: 72.8277 },
      { name: "Colaba", lat: 18.9067, lng: 72.8147 },
      { name: "Powai", lat: 19.1176, lng: 72.906 },
      { name: "Thane West", lat: 19.2183, lng: 72.9781 },
      { name: "Vashi, Navi Mumbai", lat: 19.0771, lng: 72.9986 },
      { name: "Alibaug Town", lat: 18.6414, lng: 72.8722 }
    ]
  },
  {
    city: "Pune",
    state: "Maharashtra",
    tagline: "Tree-Lined Cafes, Sahyadri Hills & Thalis",
    localities: [
      { name: "Koregaon Park", lat: 18.5362, lng: 73.894 },
      { name: "Kothrud", lat: 18.5074, lng: 73.8077 },
      { name: "Viman Nagar", lat: 18.5679, lng: 73.9143 },
      { name: "Baner", lat: 18.559, lng: 73.7868 },
      { name: "Hinjewadi", lat: 18.5913, lng: 73.7389 },
      { name: "Lonavala", lat: 18.7557, lng: 73.4091 },
      { name: "Mulshi Village", lat: 18.5011, lng: 73.5131 }
    ]
  },
  {
    city: "Nagpur",
    state: "Maharashtra",
    tagline: "Orange City Saoji Spices & Vidarbha Kitchens",
    localities: [
      { name: "Dharampeth", lat: 21.1404, lng: 79.0594 },
      { name: "Sitabuldi", lat: 21.1438, lng: 79.0806 },
      { name: "Sadar", lat: 21.1587, lng: 79.0785 },
      { name: "Wardha", lat: 20.7453, lng: 78.6022 },
      { name: "Ramtek", lat: 21.3941, lng: 79.3266 },
      { name: "Kamptee", lat: 21.2244, lng: 79.1904 }
    ]
  },
  {
    city: "Nashik",
    state: "Maharashtra",
    tagline: "Vineyard Bistros, Misal Hubs & Temple Towns",
    localities: [
      { name: "College Road", lat: 20.0059, lng: 73.7604 },
      { name: "Gangapur Road", lat: 20.0117, lng: 73.749 },
      { name: "Indira Nagar", lat: 19.9746, lng: 73.7804 },
      { name: "Igatpuri", lat: 19.6967, lng: 73.5625 },
      { name: "Trimbakeshwar", lat: 19.9322, lng: 73.5307 },
      { name: "Shirdi", lat: 19.7645, lng: 74.4762 }
    ]
  },
  // =========================================================================
  // DELHI NCR & HARYANA
  // =========================================================================
  {
    city: "Delhi NCR",
    state: "Delhi (NCT)",
    tagline: "Mughlai Heritage, CP Bistros & Noida Hubs",
    localities: [
      { name: "Connaught Place", lat: 28.6315, lng: 77.2167 },
      { name: "Cyber Hub, Gurugram", lat: 28.495, lng: 77.0895 },
      { name: "Hauz Khas", lat: 28.5494, lng: 77.2001 },
      { name: "Saket", lat: 28.5245, lng: 77.2066 },
      { name: "Noida Sector 18", lat: 28.5708, lng: 77.3261 },
      { name: "Rohini Sector 7", lat: 28.7041, lng: 77.1025 },
      { name: "Dwarka Sector 12", lat: 28.5921, lng: 77.046 }
    ]
  },
  {
    city: "Gurugram",
    state: "Haryana",
    tagline: "Millennium City Fine Dining & Sohna Road",
    localities: [
      { name: "DLF Cyber City", lat: 28.495, lng: 77.0895 },
      { name: "Sector 29", lat: 28.4682, lng: 77.0628 },
      { name: "Sohna", lat: 28.2487, lng: 77.0653 },
      { name: "Golf Course Road", lat: 28.4508, lng: 77.0972 },
      { name: "Manesar", lat: 28.3549, lng: 76.9396 },
      { name: "Pataudi", lat: 28.3257, lng: 76.7793 }
    ]
  },
  {
    city: "Faridabad",
    state: "Haryana",
    tagline: "Surajkund Cafes, Sector Markets & Palwal",
    localities: [
      { name: "Sector 15 Market", lat: 28.3979, lng: 77.3227 },
      { name: "NIT Faridabad", lat: 28.3905, lng: 77.2981 },
      { name: "Surajkund", lat: 28.4841, lng: 77.2856 },
      { name: "Ballabhgarh", lat: 28.3404, lng: 77.3211 },
      { name: "Palwal", lat: 28.1487, lng: 77.332 }
    ]
  },
  {
    city: "Karnal & Panipat",
    state: "Haryana",
    tagline: "GT Road Dhabas, Kurukshetra & Rice Bowl Towns",
    localities: [
      { name: "Model Town, Karnal", lat: 29.6857, lng: 76.9905 },
      { name: "Panipat GT Road", lat: 29.3909, lng: 76.9635 },
      { name: "Kurukshetra", lat: 29.9695, lng: 76.8783 },
      { name: "Kaithal", lat: 29.8015, lng: 76.3996 },
      { name: "Gharaunda", lat: 29.5387, lng: 76.9718 },
      { name: "Sonipat", lat: 28.9931, lng: 77.0151 }
    ]
  },
  // =========================================================================
  // HIMACHAL PRADESH (ALL 12 DISTRICTS + MAIN CITIES, TOWNS & VILLAGES)
  // =========================================================================
  {
    city: "Shimla",
    state: "Himachal Pradesh",
    tagline: "Queen of Hills: Mall Road Bakeries & Apple Valley Towns",
    localities: [
      { name: "Mall Road, Shimla", lat: 31.1048, lng: 77.1734 },
      { name: "Sanjauli", lat: 31.1023, lng: 77.1924 },
      { name: "Chotta Shimla", lat: 31.0937, lng: 77.1859 },
      { name: "Kufri", lat: 31.0979, lng: 77.2678 },
      { name: "Mashobra", lat: 31.1292, lng: 77.2292 },
      { name: "Theog", lat: 31.1213, lng: 77.3539 },
      { name: "Narkanda", lat: 31.2587, lng: 77.4602 },
      { name: "Rampur Bushahr", lat: 31.4496, lng: 77.6295 },
      { name: "Rohru", lat: 31.2036, lng: 77.7524 }
    ]
  },
  {
    city: "Kangra",
    state: "Himachal Pradesh",
    tagline: "Dhauladhar Foothills: Dharamshala, Palampur & Bir Villages",
    localities: [
      { name: "Dharamshala", lat: 32.219, lng: 76.3234 },
      { name: "McLeod Ganj", lat: 32.2426, lng: 76.3213 },
      { name: "Palampur", lat: 32.1109, lng: 76.5363 },
      { name: "Kangra Town", lat: 32.0998, lng: 76.2691 },
      { name: "Bir Billing", lat: 32.0434, lng: 76.7235 },
      { name: "Baijnath", lat: 32.0528, lng: 76.647 },
      { name: "Pragpur Heritage Village", lat: 31.8256, lng: 76.2248 },
      { name: "Nurpur", lat: 32.2994, lng: 75.8819 },
      { name: "Jawalamukhi", lat: 31.8746, lng: 76.3243 }
    ]
  },
  {
    city: "Kullu",
    state: "Himachal Pradesh",
    tagline: "Beas & Parvati Valleys: Manali, Kasol & Mountain Villages",
    localities: [
      { name: "Kullu Town (Dhalpur)", lat: 31.9579, lng: 77.1095 },
      { name: "Manali Mall Road", lat: 32.2432, lng: 77.1892 },
      { name: "Old Manali", lat: 32.2564, lng: 77.1823 },
      { name: "Kasol", lat: 32.01, lng: 77.315 },
      { name: "Vashisht Village", lat: 32.2654, lng: 77.1874 },
      { name: "Naggar Village", lat: 32.1455, lng: 77.1636 },
      { name: "Tosh Village", lat: 32.0155, lng: 77.4508 },
      { name: "Bhuntar", lat: 31.8797, lng: 77.145 },
      { name: "Banjar (Jibhi)", lat: 31.6373, lng: 77.3446 }
    ]
  },
  {
    city: "Mandi",
    state: "Himachal Pradesh",
    tagline: "Chhoti Kashi: Mandi, Sundernagar & Barot Valley",
    localities: [
      { name: "Mandi Town (Seri Bazar)", lat: 31.7088, lng: 76.932 },
      { name: "Sundernagar", lat: 31.5319, lng: 76.8902 },
      { name: "Ner Chowk", lat: 31.6083, lng: 76.9158 },
      { name: "Jogindernagar", lat: 31.9912, lng: 76.7897 },
      { name: "Rewalsar", lat: 31.6344, lng: 76.8339 },
      { name: "Barot Valley", lat: 32.0369, lng: 76.8458 },
      { name: "Karsog", lat: 31.3849, lng: 77.2063 },
      { name: "Pandoh", lat: 31.6699, lng: 77.0537 }
    ]
  },
  {
    city: "Solan",
    state: "Himachal Pradesh",
    tagline: "Mushroom City: Kasauli Hills, Baddi & Heritage Towns",
    localities: [
      { name: "Solan Mall Road", lat: 30.9045, lng: 77.0967 },
      { name: "Kasauli", lat: 30.9013, lng: 76.9649 },
      { name: "Baddi", lat: 30.9578, lng: 76.7914 },
      { name: "Nalagarh", lat: 31.0442, lng: 76.7166 },
      { name: "Parwanoo", lat: 30.8372, lng: 76.9614 },
      { name: "Barog", lat: 30.8887, lng: 77.0813 },
      { name: "Chail", lat: 30.9675, lng: 77.1912 },
      { name: "Arki", lat: 31.1519, lng: 76.966 }
    ]
  },
  {
    city: "Hamirpur",
    state: "Himachal Pradesh",
    tagline: "Shivalik Foothills: Hamirpur, Nadaun & Sujanpur Tira",
    localities: [
      { name: "Hamirpur Gandhi Chowk", lat: 31.6862, lng: 76.5213 },
      { name: "Nadaun", lat: 31.7803, lng: 76.3455 },
      { name: "Sujanpur Tira", lat: 31.8336, lng: 76.5056 },
      { name: "Barsar", lat: 31.5306, lng: 76.4622 },
      { name: "Bhoranj", lat: 31.6476, lng: 76.6487 },
      { name: "Deotsidh (Baba Balak Nath)", lat: 31.4911, lng: 76.4534 }
    ]
  },
  {
    city: "Una",
    state: "Himachal Pradesh",
    tagline: "Swan River Valley: Una, Amb, Gagret & Chintpurni",
    localities: [
      { name: "Una Town", lat: 31.4685, lng: 76.2708 },
      { name: "Amb", lat: 31.6836, lng: 76.1201 },
      { name: "Gagret", lat: 31.6634, lng: 76.0649 },
      { name: "Chintpurni", lat: 31.8077, lng: 76.1243 },
      { name: "Bangana", lat: 31.6352, lng: 76.3186 },
      { name: "Haroli", lat: 31.4419, lng: 76.1913 },
      { name: "Mehatpur", lat: 31.4103, lng: 76.3324 }
    ]
  },
  {
    city: "Bilaspur (HP)",
    state: "Himachal Pradesh",
    tagline: "Gobind Sagar Lake: Bilaspur, Ghumarwin & Naina Devi",
    localities: [
      { name: "Bilaspur New Town", lat: 31.326, lng: 76.7628 },
      { name: "Ghumarwin", lat: 31.4411, lng: 76.7058 },
      { name: "Naina Devi", lat: 31.3054, lng: 76.5376 },
      { name: "Swarghat", lat: 31.2286, lng: 76.7278 },
      { name: "Jhandutta", lat: 31.4041, lng: 76.6186 },
      { name: "Barmana", lat: 31.3849, lng: 76.8277 }
    ]
  },
  {
    city: "Chamba",
    state: "Himachal Pradesh",
    tagline: "Ravi Valley Meadows: Chamba, Dalhousie & Khajjiar",
    localities: [
      { name: "Chamba Chaugan", lat: 32.5534, lng: 76.1258 },
      { name: "Dalhousie", lat: 32.5387, lng: 75.971 },
      { name: "Khajjiar", lat: 32.5558, lng: 76.0656 },
      { name: "Bharmour", lat: 32.4428, lng: 76.5322 },
      { name: "Banikhet", lat: 32.5483, lng: 75.9489 },
      { name: "Tissa", lat: 32.8339, lng: 76.1489 }
    ]
  },
  {
    city: "Sirmaur",
    state: "Himachal Pradesh",
    tagline: "Nahan Ridge, Paonta Sahib & Renukaji Lake Villages",
    localities: [
      { name: "Nahan Town", lat: 30.5596, lng: 77.2954 },
      { name: "Paonta Sahib", lat: 30.4382, lng: 77.6197 },
      { name: "Rajgarh", lat: 30.8548, lng: 77.2981 },
      { name: "Renukaji", lat: 30.6122, lng: 77.4547 },
      { name: "Sarahan (Sirmaur)", lat: 30.7289, lng: 77.1858 },
      { name: "Dadahu", lat: 30.6054, lng: 77.4342 }
    ]
  },
  {
    city: "Kinnaur",
    state: "Himachal Pradesh",
    tagline: "Baspa Apple Valleys: Reckong Peo, Kalpa & Chitkul Village",
    localities: [
      { name: "Reckong Peo", lat: 31.5419, lng: 78.2738 },
      { name: "Kalpa Village", lat: 31.5356, lng: 78.2535 },
      { name: "Sangla Valley", lat: 31.4256, lng: 78.2654 },
      { name: "Chitkul Village", lat: 31.3511, lng: 78.4369 },
      { name: "Nichar (Bhaba Nagar)", lat: 31.5515, lng: 77.9616 },
      { name: "Nako Village", lat: 31.8804, lng: 78.6285 }
    ]
  },
  {
    city: "Lahaul & Spiti",
    state: "Himachal Pradesh",
    tagline: "Trans-Himalayan Cafes: Keylong, Kaza, Sissu & Tabo",
    localities: [
      { name: "Keylong", lat: 32.571, lng: 77.032 },
      { name: "Kaza (Spiti)", lat: 32.2276, lng: 78.0706 },
      { name: "Sissu Village", lat: 32.4783, lng: 77.1292 },
      { name: "Tabo Village", lat: 32.0942, lng: 78.3822 },
      { name: "Jispa", lat: 32.6377, lng: 77.1846 },
      { name: "Kibber Village", lat: 32.3324, lng: 78.0085 },
      { name: "Udaipur (Lahaul)", lat: 32.7249, lng: 76.6631 }
    ]
  },
  // =========================================================================
  // UTTARAKHAND
  // =========================================================================
  {
    city: "Dehradun",
    state: "Uttarakhand",
    tagline: "Doon Valley Roasters, Mussoorie & Rishikesh",
    localities: [
      { name: "Rajpur Road", lat: 30.3591, lng: 78.0686 },
      { name: "Jakhan", lat: 30.3652, lng: 78.0672 },
      { name: "Clock Tower", lat: 30.3244, lng: 78.0419 },
      { name: "Mussoorie Mall Road", lat: 30.4598, lng: 78.0644 },
      { name: "Rishikesh (Tapovan)", lat: 30.129, lng: 78.3164 },
      { name: "Chakrata", lat: 30.7034, lng: 77.8689 }
    ]
  },
  {
    city: "Nainital & Kumaon",
    state: "Uttarakhand",
    tagline: "Kumaon Lakes, Haldwani, Almora & Village Retreats",
    localities: [
      { name: "Mall Road, Nainital", lat: 29.3803, lng: 79.4636 },
      { name: "Haldwani", lat: 29.2183, lng: 79.513 },
      { name: "Bhimtal", lat: 29.3461, lng: 79.5519 },
      { name: "Mukteshwar Village", lat: 29.4722, lng: 79.6479 },
      { name: "Almora", lat: 29.5892, lng: 79.6467 },
      { name: "Ranikhet", lat: 29.6434, lng: 79.4322 },
      { name: "Kainchi Dham", lat: 29.4235, lng: 79.5117 }
    ]
  },
  {
    city: "Haridwar & Roorkee",
    state: "Uttarakhand",
    tagline: "Ganga Ghats, Campus Kitchens & Highway Dhabas",
    localities: [
      { name: "Har Ki Pauri, Haridwar", lat: 29.9567, lng: 78.171 },
      { name: "Jwalapur", lat: 29.9206, lng: 78.1051 },
      { name: "Roorkee Civil Lines", lat: 29.8543, lng: 77.888 },
      { name: "Kankhal", lat: 29.9234, lng: 78.1489 },
      { name: "Laksar", lat: 29.7579, lng: 78.0445 }
    ]
  },
  // =========================================================================
  // PUNJAB & CHANDIGARH
  // =========================================================================
  {
    city: "Chandigarh",
    state: "Chandigarh (UT)",
    tagline: "Tandoori Platters, Boulevard Roasters & Mohali",
    localities: [
      { name: "Sector 17", lat: 30.7415, lng: 76.7832 },
      { name: "Sector 35", lat: 30.7235, lng: 76.7616 },
      { name: "Sector 26", lat: 30.7279, lng: 76.8047 },
      { name: "Mohali Phase 7", lat: 30.7046, lng: 76.7179 },
      { name: "Panchkula Sector 11", lat: 30.6915, lng: 76.8537 },
      { name: "Kharar", lat: 30.7462, lng: 76.6469 }
    ]
  },
  {
    city: "Amritsar",
    state: "Punjab",
    tagline: "Charcoal Kulchas, Butter Chicken, Lassi & Border Towns",
    localities: [
      { name: "Ranjit Avenue", lat: 31.6534, lng: 74.8569 },
      { name: "Lawrence Road", lat: 31.6401, lng: 74.8725 },
      { name: "Hall Bazar", lat: 31.6247, lng: 74.8759 },
      { name: "Model Town", lat: 31.6376, lng: 74.8557 },
      { name: "Tarn Taran", lat: 31.4519, lng: 74.9277 },
      { name: "Attari", lat: 31.5994, lng: 74.5976 }
    ]
  },
  {
    city: "Ludhiana",
    state: "Punjab",
    tagline: "Sarabha Nagar Grills, Malwa Dhabas & Tehsils",
    localities: [
      { name: "Sarabha Nagar", lat: 30.8858, lng: 75.8184 },
      { name: "Model Town, Ludhiana", lat: 30.8891, lng: 75.8442 },
      { name: "Civil Lines", lat: 30.9122, lng: 75.839 },
      { name: "Khanna", lat: 30.7064, lng: 76.2219 },
      { name: "Jagraon", lat: 30.7885, lng: 75.4737 },
      { name: "Mullanpur Dakha", lat: 30.8404, lng: 75.676 }
    ]
  },
  {
    city: "Jalandhar & Patiala",
    state: "Punjab",
    tagline: "Doaba Markets, Royal Patiala & Heritage Towns",
    localities: [
      { name: "Model Town, Jalandhar", lat: 31.3095, lng: 75.5762 },
      { name: "Phagwara", lat: 31.224, lng: 75.7708 },
      { name: "Leela Bhawan, Patiala", lat: 30.3398, lng: 76.3869 },
      { name: "Rajpura", lat: 30.484, lng: 76.594 },
      { name: "Kartarpur", lat: 31.4414, lng: 75.4979 },
      { name: "Nabha", lat: 30.3765, lng: 76.1528 }
    ]
  },
  // =========================================================================
  // RAJASTHAN
  // =========================================================================
  {
    city: "Jaipur",
    state: "Rajasthan",
    tagline: "Pink City Royal Curries, Heritage Sweets & Amber",
    localities: [
      { name: "C-Scheme", lat: 26.9056, lng: 75.7995 },
      { name: "Malviya Nagar", lat: 26.8549, lng: 75.8243 },
      { name: "Vaishali Nagar", lat: 26.9116, lng: 75.744 },
      { name: "MI Road", lat: 26.9154, lng: 75.8056 },
      { name: "Amber", lat: 26.9855, lng: 75.8513 },
      { name: "Sanganer", lat: 26.8172, lng: 75.7885 },
      { name: "Bagru Village", lat: 26.8131, lng: 75.5453 }
    ]
  },
  {
    city: "Udaipur",
    state: "Rajasthan",
    tagline: "Lake City Rooftops, Mewar Thalis & Nathdwara",
    localities: [
      { name: "Fateh Sagar", lat: 24.5994, lng: 73.6716 },
      { name: "Hiran Magri", lat: 24.5582, lng: 73.702 },
      { name: "Old City (Gangaur Ghat)", lat: 24.5791, lng: 73.6819 },
      { name: "Nathdwara", lat: 24.9277, lng: 73.8165 },
      { name: "Kumbhalgarh", lat: 25.1497, lng: 73.5812 },
      { name: "Delwara Village", lat: 24.7824, lng: 73.7519 }
    ]
  },
  {
    city: "Jodhpur & Pushkar",
    state: "Rajasthan",
    tagline: "Blue City Mirchi Bada, Ajmer, Pushkar & Desert Villages",
    localities: [
      { name: "Sardarpura, Jodhpur", lat: 26.2772, lng: 73.0089 },
      { name: "Ratanada", lat: 26.2692, lng: 73.0282 },
      { name: "Mandore", lat: 26.3512, lng: 73.0352 },
      { name: "Osian Village", lat: 26.7279, lng: 72.9061 },
      { name: "Ajmer Civil Lines", lat: 26.4691, lng: 74.639 },
      { name: "Pushkar", lat: 26.4897, lng: 74.5511 }
    ]
  },
  // =========================================================================
  // UTTAR PRADESH
  // =========================================================================
  {
    city: "Lucknow",
    state: "Uttar Pradesh",
    tagline: "Awadhi Kebabs, Slow-Simmered Biryanis & Heritage Towns",
    localities: [
      { name: "Hazratganj", lat: 26.85, lng: 80.9462 },
      { name: "Gomti Nagar", lat: 26.854, lng: 81.0005 },
      { name: "Aliganj", lat: 26.8903, lng: 80.9463 },
      { name: "Indira Nagar", lat: 26.8797, lng: 80.9912 },
      { name: "Kakori", lat: 26.8768, lng: 80.7932 },
      { name: "Malihabad", lat: 26.9175, lng: 80.7089 },
      { name: "Barabanki", lat: 26.9265, lng: 81.1834 }
    ]
  },
  {
    city: "Varanasi",
    state: "Uttar Pradesh",
    tagline: "Kashi Ghats, Banarasi Chaat, Sarnath & Craft Towns",
    localities: [
      { name: "Assi Ghat", lat: 25.2892, lng: 83.0067 },
      { name: "Sigra", lat: 25.3137, lng: 82.9896 },
      { name: "Lanka", lat: 25.282, lng: 82.9999 },
      { name: "Sarnath", lat: 25.3762, lng: 83.0227 },
      { name: "Mughalsarai (DDU Nagar)", lat: 25.2817, lng: 83.1181 },
      { name: "Ramnagar", lat: 25.2683, lng: 83.0279 }
    ]
  },
  {
    city: "Agra & Mathura",
    state: "Uttar Pradesh",
    tagline: "Taj City Mughlai Grills, Vrindavan & Braj Towns",
    localities: [
      { name: "Tajganj, Agra", lat: 27.1619, lng: 78.0422 },
      { name: "Sadar Bazar, Agra", lat: 27.1605, lng: 78.0108 },
      { name: "Fatehpur Sikri", lat: 27.0945, lng: 77.6679 },
      { name: "Mathura Holi Gate", lat: 27.4924, lng: 77.6737 },
      { name: "Vrindavan", lat: 27.565, lng: 77.6593 },
      { name: "Govardhan", lat: 27.4957, lng: 77.4655 }
    ]
  },
  {
    city: "Prayagraj & Kanpur",
    state: "Uttar Pradesh",
    tagline: "Sangam City Kitchens, Swaroop Nagar & Industrial Hubs",
    localities: [
      { name: "Civil Lines, Prayagraj", lat: 25.4484, lng: 81.8333 },
      { name: "Jhusi", lat: 25.4358, lng: 81.9036 },
      { name: "Naini", lat: 25.3941, lng: 81.8692 },
      { name: "Swaroop Nagar, Kanpur", lat: 26.4809, lng: 80.3149 },
      { name: "Kakadeo, Kanpur", lat: 26.4765, lng: 80.2966 },
      { name: "Bithoor", lat: 26.6126, lng: 80.2719 }
    ]
  },
  // =========================================================================
  // TELANGANA & ANDHRA PRADESH
  // =========================================================================
  {
    city: "Hyderabad",
    state: "Telangana",
    tagline: "Royal Dum Handis, Artisan Roasters & IT Corridor",
    localities: [
      { name: "Jubilee Hills", lat: 17.4326, lng: 78.4071 },
      { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
      { name: "Madhapur", lat: 17.4483, lng: 78.3915 },
      { name: "Gachibowli", lat: 17.4401, lng: 78.3489 },
      { name: "Shamshabad", lat: 17.2543, lng: 78.4017 },
      { name: "Pochampally Village", lat: 17.3458, lng: 78.8172 }
    ]
  },
  {
    city: "Warangal",
    state: "Telangana",
    tagline: "Kakatiya Spice Kitchens, Hanamkonda & Karimnagar",
    localities: [
      { name: "Hanamkonda", lat: 18.0072, lng: 79.5584 },
      { name: "Kazipet", lat: 17.9776, lng: 79.5145 },
      { name: "Warangal Fort Area", lat: 17.9571, lng: 79.6152 },
      { name: "Karimnagar", lat: 18.4386, lng: 79.1288 },
      { name: "Nizamabad", lat: 18.6725, lng: 78.0941 }
    ]
  },
  {
    city: "Visakhapatnam",
    state: "Andhra Pradesh",
    tagline: "Coastal Spice Kitchens, Bayfront Cafes & Araku",
    localities: [
      { name: "MVP Colony", lat: 17.7414, lng: 83.3347 },
      { name: "Beach Road", lat: 17.7165, lng: 83.3292 },
      { name: "Dwaraka Nagar", lat: 17.7289, lng: 83.3075 },
      { name: "Bheemili", lat: 17.8902, lng: 83.4555 },
      { name: "Anakapalle", lat: 17.6896, lng: 83.0024 },
      { name: "Araku Valley", lat: 18.3273, lng: 82.8775 }
    ]
  },
  {
    city: "Vijayawada & Tirupati",
    state: "Andhra Pradesh",
    tagline: "Krishna Delta Tiffins, Guntur Spice & Temple Towns",
    localities: [
      { name: "Benz Circle, Vijayawada", lat: 16.4981, lng: 80.6542 },
      { name: "Guntur (Brodipet)", lat: 16.3067, lng: 80.4365 },
      { name: "Amaravati", lat: 16.5131, lng: 80.5165 },
      { name: "Tirupati Main", lat: 13.6288, lng: 79.4192 },
      { name: "Kakinada", lat: 16.9891, lng: 82.2475 }
    ]
  },
  // =========================================================================
  // TAMIL NADU & PUDUCHERRY
  // =========================================================================
  {
    city: "Chennai",
    state: "Tamil Nadu",
    tagline: "Filter Coffee Mornings, Marina Breeze & Coastal Spice",
    localities: [
      { name: "Adyar", lat: 13.0012, lng: 80.2565 },
      { name: "T. Nagar", lat: 13.0418, lng: 80.2341 },
      { name: "Anna Nagar", lat: 13.085, lng: 80.2101 },
      { name: "Besant Nagar", lat: 13.0003, lng: 80.2667 },
      { name: "Velachery", lat: 12.9815, lng: 80.218 },
      { name: "Mahabalipuram", lat: 12.6208, lng: 80.1945 }
    ]
  },
  {
    city: "Coimbatore & Nilgiris",
    state: "Tamil Nadu",
    tagline: "Kongunadu Tiffins, Ooty Hill Cafes & Pollachi",
    localities: [
      { name: "RS Puram, Coimbatore", lat: 11.0089, lng: 76.9503 },
      { name: "Gandhipuram", lat: 11.0168, lng: 76.9674 },
      { name: "Pollachi", lat: 10.6583, lng: 77.0085 },
      { name: "Ooty (Udhagamandalam)", lat: 11.4102, lng: 76.695 },
      { name: "Coonoor", lat: 11.353, lng: 76.7959 }
    ]
  },
  {
    city: "Madurai",
    state: "Tamil Nadu",
    tagline: "Temple City Kari Dosas, Jigarthanda & Kodaikanal",
    localities: [
      { name: "KK Nagar, Madurai", lat: 9.9301, lng: 78.1469 },
      { name: "Anna Nagar, Madurai", lat: 9.9195, lng: 78.1486 },
      { name: "Kodaikanal", lat: 10.2381, lng: 77.4892 },
      { name: "Rameswaram", lat: 9.2876, lng: 79.3129 },
      { name: "Dindigul", lat: 10.3624, lng: 77.9695 }
    ]
  },
  {
    city: "Puducherry",
    state: "Puducherry (UT)",
    tagline: "French Quarter Patisseries, Auroville & Coastal Curries",
    localities: [
      { name: "White Town", lat: 11.9338, lng: 79.8351 },
      { name: "Heritage Town", lat: 11.9367, lng: 79.8266 },
      { name: "Lawspet", lat: 11.9532, lng: 79.8118 },
      { name: "Auroville", lat: 12.0069, lng: 79.8105 },
      { name: "Karaikal", lat: 10.9254, lng: 79.838 }
    ]
  },
  // =========================================================================
  // KERALA
  // =========================================================================
  {
    city: "Kochi",
    state: "Kerala",
    tagline: "Malabar Spices, Harbour Cafes & Backwater Villages",
    localities: [
      { name: "Fort Kochi", lat: 9.9658, lng: 76.2421 },
      { name: "MG Road", lat: 9.9746, lng: 76.2836 },
      { name: "Edappally", lat: 10.0261, lng: 76.3125 },
      { name: "Kakkanad", lat: 10.0159, lng: 76.3419 },
      { name: "Kumbalangi Village", lat: 9.8653, lng: 76.2849 },
      { name: "Cherai Beach", lat: 10.1419, lng: 76.1782 },
      { name: "Munnar Hills", lat: 10.0889, lng: 77.0595 }
    ]
  },
  {
    city: "Thiruvananthapuram",
    state: "Kerala",
    tagline: "Capital Sadhyas, Kovalam Coast & Varkala Cliffs",
    localities: [
      { name: "Kowdiar", lat: 8.5241, lng: 76.9606 },
      { name: "Technopark (Kazhakkoottam)", lat: 8.5581, lng: 76.8815 },
      { name: "Kovalam", lat: 8.4004, lng: 76.9787 },
      { name: "Varkala Cliff", lat: 8.7379, lng: 76.7163 },
      { name: "Neyyattinkara", lat: 8.4027, lng: 77.087 }
    ]
  },
  {
    city: "Kozhikode & Wayanad",
    state: "Kerala",
    tagline: "Malabar Dum Biryanis, Wayanad Hills & Thrissur",
    localities: [
      { name: "Beach Road, Kozhikode", lat: 11.2588, lng: 75.7804 },
      { name: "Kalpetta, Wayanad", lat: 11.6103, lng: 76.0827 },
      { name: "Sulthan Bathery", lat: 11.6626, lng: 76.257 },
      { name: "Swaraj Round, Thrissur", lat: 10.5276, lng: 76.2144 },
      { name: "Guruvayur", lat: 10.5941, lng: 76.0366 }
    ]
  },
  // =========================================================================
  // WEST BENGAL & SIKKIM
  // =========================================================================
  {
    city: "Kolkata",
    state: "West Bengal",
    tagline: "Park Street Classics, Bengali Mishti & Heritage Towns",
    localities: [
      { name: "Park Street", lat: 22.5513, lng: 88.3526 },
      { name: "Salt Lake", lat: 22.5867, lng: 88.4171 },
      { name: "Ballygunge", lat: 22.528, lng: 88.3659 },
      { name: "New Town", lat: 22.5924, lng: 88.4847 },
      { name: "Howrah", lat: 22.5958, lng: 88.2636 },
      { name: "Santiniketan", lat: 23.6797, lng: 87.6852 }
    ]
  },
  {
    city: "Siliguri & Darjeeling",
    state: "West Bengal",
    tagline: "Dooars Tea Gardens, Himalayan Momos & Hill Villages",
    localities: [
      { name: "Sevoke Road, Siliguri", lat: 26.7377, lng: 88.4319 },
      { name: "Chowrasta, Darjeeling", lat: 27.041, lng: 88.2663 },
      { name: "Kurseong", lat: 26.8821, lng: 88.2789 },
      { name: "Kalimpong", lat: 27.0594, lng: 88.4695 },
      { name: "Mirik Village", lat: 26.8855, lng: 88.1872 }
    ]
  },
  {
    city: "Gangtok",
    state: "Sikkim",
    tagline: "MG Marg Bistros, Momos & Himalayan Mountain Villages",
    localities: [
      { name: "MG Marg", lat: 27.3292, lng: 88.6122 },
      { name: "Tadong", lat: 27.3106, lng: 88.5978 },
      { name: "Deorali", lat: 27.3189, lng: 88.6054 },
      { name: "Namchi", lat: 27.167, lng: 88.3652 },
      { name: "Pelling", lat: 27.3198, lng: 88.24 },
      { name: "Ravangla", lat: 27.3067, lng: 88.364 },
      { name: "Lachung Village", lat: 27.6891, lng: 88.743 }
    ]
  },
  // =========================================================================
  // GUJARAT & DAMAN/DIU
  // =========================================================================
  {
    city: "Ahmedabad",
    state: "Gujarat",
    tagline: "Farsan Feasts, Courtyard Kitchens & Gandhinagar",
    localities: [
      { name: "SG Highway", lat: 23.0469, lng: 72.5076 },
      { name: "Navrangpura", lat: 23.0375, lng: 72.5612 },
      { name: "Prahlad Nagar", lat: 23.0121, lng: 72.5079 },
      { name: "Bodakdev", lat: 23.0402, lng: 72.5123 },
      { name: "Gandhinagar Sector 11", lat: 23.2156, lng: 72.6369 },
      { name: "Adalaj Village", lat: 23.1667, lng: 72.5801 }
    ]
  },
  {
    city: "Surat",
    state: "Gujarat",
    tagline: "Diamond City Street Bites, Vesu & Saputara Hills",
    localities: [
      { name: "Vesu", lat: 21.1418, lng: 72.7709 },
      { name: "Piplod", lat: 21.1583, lng: 72.7785 },
      { name: "Adajan", lat: 21.1959, lng: 72.7933 },
      { name: "Navsari", lat: 20.9467, lng: 72.952 },
      { name: "Saputara Hill Village", lat: 20.5761, lng: 73.7481 }
    ]
  },
  {
    city: "Vadodara & Rajkot",
    state: "Gujarat",
    tagline: "Banyan City Kitchens, Saurashtra Thalis & Coastal Towns",
    localities: [
      { name: "Alkapuri, Vadodara", lat: 22.3106, lng: 73.1714 },
      { name: "Fatehgunj, Vadodara", lat: 22.3223, lng: 73.1869 },
      { name: "Kalawad Road, Rajkot", lat: 22.2856, lng: 70.7586 },
      { name: "Dwarka", lat: 22.2442, lng: 68.9685 },
      { name: "Somnath (Veraval)", lat: 20.888, lng: 70.4012 }
    ]
  },
  {
    city: "Daman & Silvassa",
    state: "Dadra & Nagar Haveli and Daman & Diu (UT)",
    tagline: "Coastal Promenade Grills, Diu & Silvassa",
    localities: [
      { name: "Nani Daman", lat: 20.4143, lng: 72.8324 },
      { name: "Tokarkhada, Silvassa", lat: 20.2737, lng: 73.0056 },
      { name: "Vapi Road", lat: 20.2775, lng: 72.9896 },
      { name: "Khanvel Village", lat: 20.1306, lng: 73.0631 },
      { name: "Diu Town", lat: 20.7144, lng: 70.9874 }
    ]
  },
  // =========================================================================
  // BIHAR & JHARKHAND
  // =========================================================================
  {
    city: "Patna",
    state: "Bihar",
    tagline: "Magadh Feast Kitchens, Litti Chokha & Urban Hubs",
    localities: [
      { name: "Boring Road", lat: 25.6164, lng: 85.1173 },
      { name: "Kankarbagh", lat: 25.5991, lng: 85.1586 },
      { name: "Fraser Road", lat: 25.6093, lng: 85.1376 },
      { name: "Danapur", lat: 25.6207, lng: 85.0445 },
      { name: "Bihta", lat: 25.5579, lng: 84.8692 }
    ]
  },
  {
    city: "Gaya & Bodh Gaya",
    state: "Bihar",
    tagline: "Bodh Gaya Cafes, Rajgir Hills & Nalanda Villages",
    localities: [
      { name: "Civil Lines, Gaya", lat: 24.7914, lng: 85.0002 },
      { name: "Bodh Gaya", lat: 24.6961, lng: 84.987 },
      { name: "Rajgir", lat: 25.0258, lng: 85.4193 },
      { name: "Nalanda", lat: 25.1365, lng: 85.4438 },
      { name: "Nawada", lat: 24.8868, lng: 85.5432 }
    ]
  },
  {
    city: "Muzaffarpur & Darbhanga",
    state: "Bihar",
    tagline: "Mithila Kitchens, Litchi Orchards & Tirhut Towns",
    localities: [
      { name: "Mithanpura, Muzaffarpur", lat: 26.1157, lng: 85.391 },
      { name: "Laheriasarai, Darbhanga", lat: 26.1355, lng: 85.899 },
      { name: "Samastipur", lat: 25.8629, lng: 85.781 },
      { name: "Sitamarhi", lat: 26.5887, lng: 85.5013 },
      { name: "Hajipur", lat: 25.6858, lng: 85.2146 }
    ]
  },
  {
    city: "Ranchi",
    state: "Jharkhand",
    tagline: "Chota Nagpur Spice Houses, Falls & Hill Villages",
    localities: [
      { name: "Lalpur", lat: 23.3728, lng: 85.3357 },
      { name: "Kanke Road", lat: 23.3921, lng: 85.3177 },
      { name: "Main Road", lat: 23.3569, lng: 85.3249 },
      { name: "Ormanjhi", lat: 23.4824, lng: 85.4757 },
      { name: "McCluskieganj Village", lat: 23.6279, lng: 84.9222 },
      { name: "Khunti", lat: 23.0715, lng: 85.2784 }
    ]
  },
  {
    city: "Jamshedpur & Dhanbad",
    state: "Jharkhand",
    tagline: "Steel City Cafes, Bokaro & Deoghar",
    localities: [
      { name: "Bistupur, Jamshedpur", lat: 22.7925, lng: 86.1842 },
      { name: "Sakchi, Jamshedpur", lat: 22.8046, lng: 86.2029 },
      { name: "Bank More, Dhanbad", lat: 23.7957, lng: 86.4304 },
      { name: "Bokaro Sector 4", lat: 23.6693, lng: 86.1511 },
      { name: "Deoghar", lat: 24.4852, lng: 86.6948 }
    ]
  },
  // =========================================================================
  // MADHYA PRADESH & CHHATTISGARH
  // =========================================================================
  {
    city: "Indore",
    state: "Madhya Pradesh",
    tagline: "Sarafa Flavors, Ujjain & Malwa Heritage Towns",
    localities: [
      { name: "Vijay Nagar", lat: 22.7533, lng: 75.8937 },
      { name: "Palasia", lat: 22.7244, lng: 75.8839 },
      { name: "Rajwada", lat: 22.7184, lng: 75.8548 },
      { name: "Ujjain (Freeganj)", lat: 23.1765, lng: 75.7885 },
      { name: "Maheshwar Village", lat: 22.1764, lng: 75.5881 },
      { name: "Mhow", lat: 22.5524, lng: 75.7565 }
    ]
  },
  {
    city: "Bhopal",
    state: "Madhya Pradesh",
    tagline: "City of Lakes, Sanchi & Pachmarhi Hill Retreats",
    localities: [
      { name: "Arera Colony", lat: 23.2167, lng: 77.4344 },
      { name: "MP Nagar", lat: 23.2332, lng: 77.4343 },
      { name: "New Market", lat: 23.2367, lng: 77.3999 },
      { name: "Sanchi", lat: 23.4873, lng: 77.7418 },
      { name: "Pachmarhi", lat: 22.4674, lng: 78.4346 }
    ]
  },
  {
    city: "Jabalpur & Gwalior",
    state: "Madhya Pradesh",
    tagline: "Marble Rocks, Bundelkhand Forts & Khajuraho",
    localities: [
      { name: "Civil Lines, Jabalpur", lat: 23.1686, lng: 79.9339 },
      { name: "Bhedaghat Village", lat: 23.1306, lng: 79.8027 },
      { name: "City Centre, Gwalior", lat: 26.2089, lng: 78.1887 },
      { name: "Orchha", lat: 25.3519, lng: 78.6419 },
      { name: "Khajuraho", lat: 24.8318, lng: 79.9199 }
    ]
  },
  {
    city: "Raipur",
    state: "Chhattisgarh",
    tagline: "Central India Thalis, Bhilai & Bastar Villages",
    localities: [
      { name: "Shankar Nagar", lat: 21.2571, lng: 81.6562 },
      { name: "Civil Lines", lat: 21.2422, lng: 81.6442 },
      { name: "Telibandha", lat: 21.2407, lng: 81.6634 },
      { name: "Bhilai Civic Centre", lat: 21.1938, lng: 81.3509 },
      { name: "Jagdalpur", lat: 19.0782, lng: 82.0218 },
      { name: "Chitrakote Village", lat: 19.2072, lng: 81.7001 }
    ]
  },
  // =========================================================================
  // ODISHA & GOA
  // =========================================================================
  {
    city: "Bhubaneswar",
    state: "Odisha",
    tagline: "Temple City Kitchens, Konark & Craft Villages",
    localities: [
      { name: "Saheed Nagar", lat: 20.2896, lng: 85.8453 },
      { name: "Patia", lat: 20.3533, lng: 85.8266 },
      { name: "Jayadev Vihar", lat: 20.2994, lng: 85.8246 },
      { name: "Pipili", lat: 20.1112, lng: 85.8336 },
      { name: "Konark", lat: 19.8876, lng: 86.0945 }
    ]
  },
  {
    city: "Puri & Cuttack",
    state: "Odisha",
    tagline: "Golden Beach Kitchens, Silver City & Chilika Lagoon",
    localities: [
      { name: "Marine Drive, Puri", lat: 19.7983, lng: 85.8249 },
      { name: "Badambadi, Cuttack", lat: 20.4625, lng: 85.883 },
      { name: "Raghurajpur Heritage Village", lat: 19.8842, lng: 85.8267 },
      { name: "Chilika Barkul", lat: 19.7082, lng: 85.1749 },
      { name: "Rourkela", lat: 22.2604, lng: 84.8536 }
    ]
  },
  {
    city: "Panaji",
    state: "Goa",
    tagline: "Sunlit Shacks, Curries, Wood-Fired Ovens & Villages",
    localities: [
      { name: "Miramar", lat: 15.4813, lng: 73.8087 },
      { name: "Fontainhas", lat: 15.4981, lng: 73.8303 },
      { name: "Calangute", lat: 15.5439, lng: 73.7553 },
      { name: "Anjuna & Assagao", lat: 15.5736, lng: 73.7407 },
      { name: "Margao", lat: 15.2832, lng: 73.9862 },
      { name: "Palolem Beach Village", lat: 15.01, lng: 74.0232 }
    ]
  },
  // =========================================================================
  // ASSAM & NORTH-EAST INDIA
  // =========================================================================
  {
    city: "Guwahati",
    state: "Assam",
    tagline: "Brahmaputra Heritage Kitchens, Sualkuchi & Grills",
    localities: [
      { name: "GS Road", lat: 26.1566, lng: 91.7736 },
      { name: "Zoo Road", lat: 26.1653, lng: 91.7785 },
      { name: "Paltan Bazaar", lat: 26.1818, lng: 91.7517 },
      { name: "Kamakhya", lat: 26.1665, lng: 91.7055 },
      { name: "Sualkuchi Village", lat: 26.1714, lng: 91.5718 },
      { name: "Hajo", lat: 26.2471, lng: 91.5297 }
    ]
  },
  {
    city: "Dibrugarh & Jorhat",
    state: "Assam",
    tagline: "Upper Assam Tea Towns, Majuli Island & Kaziranga",
    localities: [
      { name: "Chowkidinghee, Dibrugarh", lat: 27.4728, lng: 94.912 },
      { name: "AT Road, Jorhat", lat: 26.7509, lng: 94.2037 },
      { name: "Majuli River Island", lat: 26.9504, lng: 94.1657 },
      { name: "Kaziranga (Kohora)", lat: 26.588, lng: 93.4071 },
      { name: "Tezpur", lat: 26.6528, lng: 92.7926 }
    ]
  },
  {
    city: "Itanagar",
    state: "Arunachal Pradesh",
    tagline: "Himalayan Bamboo Flavors, Ziro Valley & Tawang",
    localities: [
      { name: "Ganga Market", lat: 27.0844, lng: 93.6053 },
      { name: "Naharlagun", lat: 27.1045, lng: 93.6952 },
      { name: "Ziro Valley", lat: 27.5449, lng: 93.8196 },
      { name: "Tawang", lat: 27.5861, lng: 91.8594 },
      { name: "Bomdila", lat: 27.2648, lng: 92.4159 },
      { name: "Pasighat", lat: 28.0619, lng: 95.326 }
    ]
  },
  {
    city: "Imphal",
    state: "Manipur",
    tagline: "Loktak Valley Flavors, Moirang & Fresh Wok Kitchens",
    localities: [
      { name: "Thangal Bazar", lat: 24.8124, lng: 93.9368 },
      { name: "Lamphelpat", lat: 24.8256, lng: 93.9163 },
      { name: "Singjamei", lat: 24.7897, lng: 93.9389 },
      { name: "Moirang (Loktak)", lat: 24.4963, lng: 93.776 },
      { name: "Ukhrul", lat: 25.0968, lng: 94.3617 }
    ]
  },
  {
    city: "Shillong",
    state: "Meghalaya",
    tagline: "Khasi Hills Roasters, Sohra & Mawlynnong Villages",
    localities: [
      { name: "Police Bazar", lat: 25.5762, lng: 91.8825 },
      { name: "Laitumkhrah", lat: 25.5707, lng: 91.8981 },
      { name: "Nongthymmai", lat: 25.5653, lng: 91.9082 },
      { name: "Sohra (Cherrapunji)", lat: 25.2702, lng: 91.7323 },
      { name: "Mawlynnong Village", lat: 25.2022, lng: 91.9161 },
      { name: "Dawki", lat: 25.1846, lng: 92.0205 }
    ]
  },
  {
    city: "Aizawl",
    state: "Mizoram",
    tagline: "Lush Hilltop Kitchens, Reiek Village & Asian Bowls",
    localities: [
      { name: "Zarkawt", lat: 23.7336, lng: 92.7176 },
      { name: "Dawrpui", lat: 23.7271, lng: 92.7176 },
      { name: "Chaltlang", lat: 23.7495, lng: 92.7224 },
      { name: "Reiek Heritage Village", lat: 23.6797, lng: 92.6033 },
      { name: "Lunglei", lat: 22.8883, lng: 92.7347 }
    ]
  },
  {
    city: "Kohima",
    state: "Nagaland",
    tagline: "Smoked Naga Grills, Dimapur & Khonoma Village",
    localities: [
      { name: "PR Hill", lat: 25.6644, lng: 94.1045 },
      { name: "High School Junction", lat: 25.6817, lng: 94.1066 },
      { name: "Main Town", lat: 25.6751, lng: 94.1086 },
      { name: "Dimapur", lat: 25.9091, lng: 93.7266 },
      { name: "Khonoma Green Village", lat: 25.6525, lng: 94.0226 }
    ]
  },
  {
    city: "Agartala",
    state: "Tripura",
    tagline: "Royal Ujjayanta Flavors, Udaipur & Unakoti Towns",
    localities: [
      { name: "Battala", lat: 23.8295, lng: 91.2722 },
      { name: "Krishnanagar", lat: 23.8371, lng: 91.2794 },
      { name: "City Centre", lat: 23.8315, lng: 91.2868 },
      { name: "Udaipur (Matabari)", lat: 23.5326, lng: 91.4841 },
      { name: "Dharmanagar", lat: 24.3772, lng: 92.1674 }
    ]
  },
  // =========================================================================
  // JAMMU & KASHMIR, LADAKH & ISLAND UTs
  // =========================================================================
  {
    city: "Srinagar",
    state: "Jammu & Kashmir (UT)",
    tagline: "Kashmiri Wazwan, Kahwa, Gulmarg & Pahalgam Villages",
    localities: [
      { name: "Dal Gate", lat: 34.0837, lng: 74.8323 },
      { name: "Residency Road", lat: 34.0728, lng: 74.8129 },
      { name: "Lal Chowk", lat: 34.0725, lng: 74.8087 },
      { name: "Gulmarg", lat: 34.0484, lng: 74.3805 },
      { name: "Pahalgam", lat: 34.0161, lng: 75.315 },
      { name: "Sonamarg", lat: 34.2995, lng: 75.293 }
    ]
  },
  {
    city: "Jammu & Katra",
    state: "Jammu & Kashmir (UT)",
    tagline: "Winter Capital Rajma Chawal, Katra & Patnitop Hills",
    localities: [
      { name: "Gandhi Nagar, Jammu", lat: 32.7042, lng: 74.8634 },
      { name: "Residency Road, Jammu", lat: 32.7289, lng: 74.865 },
      { name: "Katra (Vaishno Devi)", lat: 32.9916, lng: 74.9318 },
      { name: "Patnitop", lat: 33.0819, lng: 75.3358 },
      { name: "Udhampur", lat: 32.916, lng: 75.1416 }
    ]
  },
  {
    city: "Leh",
    state: "Ladakh (UT)",
    tagline: "High-Altitude Bakeries, Nubra, Pangong & Kargil",
    localities: [
      { name: "Main Bazaar", lat: 34.1642, lng: 77.5848 },
      { name: "Changspa", lat: 34.1684, lng: 77.5754 },
      { name: "Skara", lat: 34.1516, lng: 77.5701 },
      { name: "Diskit, Nubra Valley", lat: 34.5446, lng: 77.5499 },
      { name: "Kargil", lat: 34.5539, lng: 76.1349 },
      { name: "Hemis Village", lat: 33.9136, lng: 77.7024 }
    ]
  },
  {
    city: "Port Blair",
    state: "Andaman & Nicobar Islands (UT)",
    tagline: "Island Seafood Grills, Havelock & Neil Islands",
    localities: [
      { name: "Aberdeen Bazaar", lat: 11.6683, lng: 92.7429 },
      { name: "Junglighat", lat: 11.6562, lng: 92.7289 },
      { name: "Haddo", lat: 11.6786, lng: 92.7212 },
      { name: "Swaraj Dweep (Havelock)", lat: 12.0124, lng: 92.9891 },
      { name: "Shaheed Dweep (Neil)", lat: 11.8312, lng: 93.0518 }
    ]
  },
  {
    city: "Kavaratti",
    state: "Lakshadweep (UT)",
    tagline: "Coral Lagoon Kitchens, Agatti & Minicoy Islands",
    localities: [
      { name: "Harbour Road", lat: 10.5669, lng: 72.6417 },
      { name: "Jetty Bazaar", lat: 10.5625, lng: 72.6369 },
      { name: "Agatti Island", lat: 10.8588, lng: 72.1945 },
      { name: "Minicoy Island", lat: 8.274, lng: 73.0496 }
    ]
  }
];
function makeSlug(val) {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
}
function fnv1aHash36(input) {
  let hash = 2166136261;
  const str = String(input || "");
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
function buildDefaultRestaurantEmail(restaurant) {
  const rawId = String(restaurant?.id || "").trim();
  const strippedId = rawId
    .toLowerCase()
    .replace(/^rest_/, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "");
  const namePart = String(restaurant?.name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 20);
  let local = strippedId || namePart || "kitchen";
  if (local.length > 52) {
    local = `${local.slice(0, 44).replace(/\.+$/, "")}.${fnv1aHash36(rawId || namePart)}`;
  }
  if (/^[0-9]+$/.test(local) && namePart) {
    local = `${namePart}.${local}`.slice(0, 56).replace(/\.+$/, "");
  }
  return `${local || "partner"}@cravix.in`;
}
function buildUniversalIndianMenu(restId, regionalTag, priceShift = 0) {
  return [
    {
      id: `item_${restId}_biryani`,
      restaurantId: restId,
      name: `${regionalTag} Royal Chicken Dum Biryani`,
      category: "Biryani",
      description: "Long-grain saffron basmati rice slow-cooked with spiced chicken, fried onions, fresh mint, and burani raita.",
      price: Math.max(99, 149 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.biryani
    },
    {
      id: `item_${restId}_mutton_biryani`,
      restaurantId: restId,
      name: "Nizam Zafrani Mutton Dum Biryani",
      category: "Biryani",
      description: "Tender goat cuts marinated overnight in saffron yogurt and sealed with fragrant aged basmati rice.",
      price: Math.max(149, 199 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.9,
      imageUrl: FOOD_IMAGES.muttonBiryani
    },
    {
      id: `item_${restId}_veg_biryani`,
      restaurantId: restId,
      name: "Subz Hyderabadi Veg Dum Biryani",
      category: "Biryani",
      description: "Garden vegetables, caramelized onions, and fragrant rose-saffron basmati steamed in a clay pot.",
      price: Math.max(89, 119 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.vegBiryani
    },
    {
      id: `item_${restId}_paneer_biryani`,
      restaurantId: restId,
      name: "Smoky Tandoori Paneer Tikka Biryani",
      category: "Biryani",
      description: "Charcoal-grilled cottage cheese cubes layered with spiced mint basmati and roasted cashews.",
      price: Math.max(99, 139 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.paneerBiryani
    },
    {
      id: `item_${restId}_butter`,
      restaurantId: restId,
      name: "Old Delhi Butter Chicken & Garlic Naan",
      category: "North Indian",
      description: "Charcoal-roasted chicken simmered in velvety tomato-fenugreek makhani gravy with two crisp garlic naans.",
      price: Math.max(119, 169 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.butterChicken
    },
    {
      id: `item_${restId}_paneer_butter`,
      restaurantId: restId,
      name: "Paneer Butter Masala & Butter Naan",
      category: "North Indian",
      description: "Soft malai paneer cubes simmered in rich tomato-cashew butter gravy with two flaky butter naans.",
      price: Math.max(99, 139 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.paneerButterMasala
    },
    {
      id: `item_${restId}_dal_makhani`,
      restaurantId: restId,
      name: "24-Hour Slow-Cooked Dal Makhani",
      category: "North Indian",
      description: "Whole black lentils simmered overnight over charcoal with white butter, cream, and roasted jeera.",
      price: Math.max(79, 109 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.dalMakhani
    },
    {
      id: `item_${restId}_paneer`,
      restaurantId: restId,
      name: "Smoky Tandoori Paneer Tikka Platter",
      category: "Tandoor",
      description: "Char-grilled cottage cheese marinated in hung curd, Kashmiri chilli, and roasted cumin with mint chutney.",
      price: Math.max(89, 129 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.paneerTikka
    },
    {
      id: `item_${restId}_murgh_kebab`,
      restaurantId: restId,
      name: "Murgh Malai Seekh Kebab (6 Pcs)",
      category: "Tandoor",
      description: "Juicy cardamom-scented chicken kebabs finished over glowing charcoal with pickled onions.",
      price: Math.max(109, 149 + priceShift),
      isVeg: false,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.seekhKebab
    },
    {
      id: `item_${restId}_thali`,
      restaurantId: restId,
      name: `${regionalTag} Signature Maharaja Thali`,
      category: "Meals",
      description: "Dal makhani, paneer lababdar, seasonal sabzi, jeera pulao, 2 butter rotis, raita, papad, and dessert.",
      price: Math.max(109, 149 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.thali
    },
    {
      id: `item_${restId}_jamun`,
      restaurantId: restId,
      name: "Warm Saffron Gulab Jamun (3 Pcs)",
      category: "Desserts",
      description: "Melt-in-mouth khoya dumplings steeped in cardamom-rose syrup topped with roasted pistachios.",
      price: 49,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.9,
      imageUrl: FOOD_IMAGES.gulabJamun
    },
    {
      id: `item_${restId}_rasmalai`,
      restaurantId: restId,
      name: "Royal Kesar Pista Rasmalai (2 Pcs)",
      category: "Desserts",
      description: "Soft chhena discs soaked in chilled saffron-cardamom rabri garnished with slivered almonds.",
      price: 59,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.9,
      imageUrl: FOOD_IMAGES.kesarRasmalai
    }
  ];
}
function buildUniversalTiffinCafeMenu(restId, localTag, priceShift = 0) {
  return [
    {
      id: `item_${restId}_dosa`,
      restaurantId: restId,
      name: "Mysore Ghee Roast Masala Dosa",
      category: "South Indian",
      description: "Golden crisp dosa roasted in pure cow ghee with spiced potato palya, red garlic chutney, and sambar.",
      price: Math.max(59, 79 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.dosa
    },
    {
      id: `item_${restId}_onion_dosa`,
      restaurantId: restId,
      name: "Crispy Onion Rava Masala Dosa",
      category: "South Indian",
      description: "Lacy semolina crepe studded with golden onions, green chillies, cumin, and roasted cashews.",
      price: Math.max(69, 89 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.onionRavaDosa
    },
    {
      id: `item_${restId}_cheese_dosa`,
      restaurantId: restId,
      name: "Double Cheese & Paneer Masala Dosa",
      category: "South Indian",
      description: "Crisp butter-roasted dosa loaded with grated mozzarella, spiced paneer bhurji, and coconut chutney.",
      price: Math.max(85, 109 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.cheeseDosa
    },
    {
      id: `item_${restId}_idli_vada`,
      restaurantId: restId,
      name: "Steamed Mallige Idli & Medu Vada Combo",
      category: "South Indian",
      description: "Three cloud-soft steamed rice idlis and two crunchy lentil vadas served with hot drumstick sambar.",
      price: Math.max(49, 59 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.idliVada
    },
    {
      id: `item_${restId}_vegthali`,
      restaurantId: restId,
      name: `${localTag} Special Vegetarian Tiffin Thali`,
      category: "Meals",
      description: "Wholesome vegetarian feast with poori, fragrant sambar, rasam, curd rice, seasonal curry, and sweet kesari.",
      price: Math.max(89, 119 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.southTiffinThali
    },
    {
      id: `item_${restId}_rajma_bowl`,
      restaurantId: restId,
      name: "Pahadi Rajma Chawal & Raita Bowl",
      category: "Meals",
      description: "Home-style red kidney beans slow-cooked with mountain spices over steamed basmati rice and cucumber raita.",
      price: Math.max(69, 89 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.rajmaChawal
    },
    {
      id: `item_${restId}_coffee`,
      restaurantId: restId,
      name: "Belgian Iced Coffee & Butter Croissant",
      category: "Cafe",
      description: "18-hour cold-steeped Chikmagalur coffee shaken with cocoa cream paired with a warm flaky croissant.",
      price: Math.max(79, 99 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.coldCoffee
    },
    {
      id: `item_${restId}_kaapi`,
      restaurantId: restId,
      name: "Madras Filter Kaapi Cold Frappe",
      category: "Cafe",
      description: "Traditional brass-filter Peaberry coffee decoction blended with chilled milk and jaggery foam.",
      price: 59,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.filterKaapi
    },
    {
      id: `item_${restId}_hazelnut`,
      restaurantId: restId,
      name: "Roasted Hazelnut Cold Coffee",
      category: "Cafe",
      description: "Double espresso shot whipped with roasted hazelnut syrup and chilled cream.",
      price: 75,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.hazelnutCoffee
    },
    {
      id: `item_${restId}_sweet`,
      restaurantId: restId,
      name: "Kesar Pistachio Gulab Jamun Box",
      category: "Desserts",
      description: "Rich golden mawa dumplings served warm in aromatic saffron sugar syrup.",
      price: 55,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.gulabJamun
    },
    {
      id: `item_${restId}_rasmalai`,
      restaurantId: restId,
      name: "Royal Kesar Rasmalai (2 Pcs)",
      category: "Desserts",
      description: "Delicate milk dumplings soaked in chilled saffron-pistachio cream.",
      price: 59,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.9,
      imageUrl: FOOD_IMAGES.kesarRasmalai
    }
  ];
}
function buildUniversalPizzeriaMenu(restId, priceShift = 0) {
  return [
    {
      id: `item_${restId}_double_cheese_pizza`,
      restaurantId: restId,
      name: 'Double Cheese Margherita Pizza (11")',
      category: "Pizza",
      description: "Hand-stretched crust layered with San Marzano sauce, extra mozzarella, aged cheddar blend, and fresh basil.",
      price: Math.max(99, 129 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.9,
      imageUrl: FOOD_IMAGES.pizza
    },
    {
      id: `item_${restId}_onion_pizza`,
      restaurantId: restId,
      name: "Caramelized Onion & Mozzarella Pizza",
      category: "Pizza",
      description: "Crispy golden crust topped with sweet caramelized red onions, crisp onion rings, oregano, and melted mozzarella.",
      price: Math.max(79, 99 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.onionPizza
    },
    {
      id: `item_${restId}_mushroom_pizza`,
      restaurantId: restId,
      name: "Wild Mushroom & Roasted Garlic Pizza",
      category: "Pizza",
      description: "Sauteed button and cremini mushrooms tossed with garlic confit, thyme, and wood-fired buffalo mozzarella.",
      price: Math.max(109, 139 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.mushroomPizza
    },
    {
      id: `item_${restId}_farmhouse_pizza`,
      restaurantId: restId,
      name: "Farmhouse Veggie Overload Pizza",
      category: "Pizza",
      description: "Loaded with crisp bell peppers, sweet corn, onions, mushrooms, black olives, and double mozzarella cheese.",
      price: Math.max(119, 149 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.farmhousePizza
    },
    {
      id: `item_${restId}_paneer_pizza`,
      restaurantId: restId,
      name: "Smoky Tandoori Paneer & Onion Pizza",
      category: "Pizza",
      description: "Charred tandoori cottage cheese cubes, red paprika, crunchy onions, and mint drizzle over molten cheese.",
      price: Math.max(129, 159 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.paneerPizza
    },
    {
      id: `item_${restId}_chicken_pizza`,
      restaurantId: restId,
      name: "Spicy Peri-Peri Chicken & Cheese Pizza",
      category: "Pizza",
      description: "Flame-grilled peri-peri chicken strips, jalapenos, red onions, and rich mozzarella on sourdough crust.",
      price: Math.max(139, 179 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.chickenPizza
    },
    {
      id: `item_${restId}_burger`,
      restaurantId: restId,
      name: "Truffle Brioche Double Smash Burger",
      category: "Burgers",
      description: "Double seared patties, aged cheddar, caramelized shallots, and house truffle aioli with skin-on fries.",
      price: Math.max(109, 149 + priceShift),
      isVeg: false,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.burger
    },
    {
      id: `item_${restId}_veg_burger`,
      restaurantId: restId,
      name: "Crispy Cheese & Mushroom Veg Burger",
      category: "Burgers",
      description: "Crunchy herb-vegetable patty topped with sauteed mushrooms, melted cheddar slice, and garlic mayo.",
      price: Math.max(79, 99 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.vegMushroomBurger
    },
    {
      id: `item_${restId}_brew`,
      restaurantId: restId,
      name: "Chilled Cold Brew Mocha Frappe",
      category: "Cafe",
      description: "Single-origin roasted espresso blended with Belgian chocolate and chilled cream.",
      price: 79,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.mochaFrappe
    },
    {
      id: `item_${restId}_brownie`,
      restaurantId: restId,
      name: "Hot Chocolate Fudge Brownie",
      category: "Desserts",
      description: "Warm dark chocolate walnut brownie drizzled with rich Belgian fudge sauce.",
      price: 69,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.fudgeBrownie
    }
  ];
}
function buildUniversalWokMenu(restId, bistroTag, priceShift = 0) {
  return [
    {
      id: `item_${restId}_noodles`,
      restaurantId: restId,
      name: "Wok-Tossed Burnt Chilli Garlic Noodles",
      category: "Chinese",
      description: "High-flame smoky street-style Hakka noodles tossed with crisp bell peppers, scallions, and roasted garlic.",
      price: Math.max(79, 109 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.noodles
    },
    {
      id: `item_${restId}_schezwan_noodles`,
      restaurantId: restId,
      name: "Fiery Schezwan Hakka Noodles",
      category: "Chinese",
      description: "Wok-seared noodles coated in house Sichuan chilli-garlic sauce with shredded cabbage and spring onions.",
      price: Math.max(89, 119 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.schezwanNoodles
    },
    {
      id: `item_${restId}_manchurian`,
      restaurantId: restId,
      name: "Crispy Veg Manchurian & Fried Rice",
      category: "Chinese",
      description: "Golden vegetable dumplings tossed in savory soy-ginger gravy paired with aromatic burnt-garlic fried rice.",
      price: Math.max(99, 129 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.vegManchurian
    },
    {
      id: `item_${restId}_momos`,
      restaurantId: restId,
      name: "Steamed Himalayan Veg Momos (8 Pcs)",
      category: "Chinese",
      description: "Hand-pleated dumplings stuffed with fresh mountain cabbage, paneer, ginger, and spicy red tomato chutney.",
      price: Math.max(59, 79 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.vegMomos
    },
    {
      id: `item_${restId}_chilli_chicken`,
      restaurantId: restId,
      name: "Wok Chilli Chicken & Egg Fried Rice",
      category: "Chinese",
      description: "Crispy chicken tossed with diced onions, capsicum, and green chillies served alongside fluffy egg fried rice.",
      price: Math.max(109, 149 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.chilliChicken
    },
    {
      id: `item_${restId}_sushi`,
      restaurantId: restId,
      name: `${bistroTag} Salmon & Avocado Sushi Platter (8 Pcs)`,
      category: "Sushi",
      description: "Hand-rolled uramaki and fresh nigiri served with pickled ginger, house soy, and freshly grated wasabi.",
      price: Math.max(169, 229 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.sushi
    },
    {
      id: `item_${restId}_veg_sushi`,
      restaurantId: restId,
      name: "Crispy Tempura Veg & Cream Cheese Maki (8 Pcs)",
      category: "Sushi",
      description: "Crunchy asparagus and avocado tempura sushi rolls topped with sesame and spicy mayo drizzle.",
      price: Math.max(129, 179 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.vegSushi
    },
    {
      id: `item_${restId}_tuna_sushi`,
      restaurantId: restId,
      name: "Spicy Tuna & Truffle Mushroom Nigiri Set",
      category: "Sushi",
      description: "Chef-curated 8-piece combo of spicy tuna rolls and seared mushroom nigiri with soy glaze.",
      price: Math.max(189, 249 + priceShift),
      isVeg: false,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.tunaNigiri
    },
    {
      id: `item_${restId}_iced_cafe`,
      restaurantId: restId,
      name: "Belgian Iced Coffee & Frappe",
      category: "Cafe",
      description: "Smooth cold-steeped coffee shaken with whipped cream and cocoa dust.",
      price: 75,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.coldCoffee
    },
    {
      id: `item_${restId}_brownie`,
      restaurantId: restId,
      name: "Warm Chocolate Fudge Brownie",
      category: "Desserts",
      description: "Decadent dark chocolate brownie served warm with roasted almonds.",
      price: 65,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.fudgeBrownie
    }
  ];
}
function buildUniversalDhabaMenu(restId, regionalTag, priceShift = 0) {
  return [
    {
      id: `item_${restId}_dhaba_double_pizza`,
      restaurantId: restId,
      name: "Double Cheese Margherita Pizza",
      category: "Pizza",
      description: "Golden pan crust loaded with double mozzarella cheese, tangy herb tomato sauce, and oregano.",
      price: Math.max(89, 119 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.pizza
    },
    {
      id: `item_${restId}_dhaba_onion_pizza`,
      restaurantId: restId,
      name: "Crunchy Onion & Capsicum Desi Pizza",
      category: "Pizza",
      description: "Oven-baked crust topped with crunchy red onions, sweet green capsicum, and melted mozzarella.",
      price: Math.max(75, 99 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.onionPizza
    },
    {
      id: `item_${restId}_dhaba_mushroom_pizza`,
      restaurantId: restId,
      name: "Roasted Mushroom & Sweet Corn Pizza",
      category: "Pizza",
      description: "Garlic-butter sauteed mushrooms, golden sweet corn, and double cheese on crisp pan crust.",
      price: Math.max(89, 119 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.mushroomPizza
    },
    {
      id: `item_${restId}_aloo_burger`,
      restaurantId: restId,
      name: "Crispy Herb Aloo Tikki Burger",
      category: "Burgers",
      description: "Spiced potato-pea patty topped with red onions, tomato, mint-tamarind mayo, and toasted bun.",
      price: Math.max(45, 59 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.6,
      imageUrl: FOOD_IMAGES.alooTikkiBurger
    },
    {
      id: `item_${restId}_paneer_burger`,
      restaurantId: restId,
      name: "Crunchy Tandoori Paneer Cheese Burger",
      category: "Burgers",
      description: "Crispy spiced cottage cheese fillet layered with melted cheddar, pickled onions, and smoky chipotle dip.",
      price: Math.max(79, 109 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.paneerBurger
    },
    {
      id: `item_${restId}_chicken_burger`,
      restaurantId: restId,
      name: "Fiery Peri-Peri Double Chicken Burger",
      category: "Burgers",
      description: "Juicy double flame-grilled chicken patties with aged cheddar, lettuce, and peri-peri sauce with fries.",
      price: Math.max(99, 139 + priceShift),
      isVeg: false,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.chickenBurger
    },
    {
      id: `item_${restId}_kulcha`,
      restaurantId: restId,
      name: `${regionalTag} Stuffed Amritsari Kulcha & Chole`,
      category: "North Indian",
      description: "Flaky tandoori potato-paneer kulcha brushed with white butter, served with spiced pindi chole and raita.",
      price: Math.max(75, 99 + priceShift),
      isVeg: true,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.amritsariKulcha
    },
    {
      id: `item_${restId}_kadhai_paneer`,
      restaurantId: restId,
      name: "Highway Kadhai Paneer & 2 Laccha Parathas",
      category: "North Indian",
      description: "Cottage cheese tossed with roasted coriander seeds, bell peppers, and onions in thick tomato masala.",
      price: Math.max(95, 129 + priceShift),
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.7,
      imageUrl: FOOD_IMAGES.kadhaiPaneer
    },
    {
      id: `item_${restId}_tandoori_chicken`,
      restaurantId: restId,
      name: "Charcoal Tandoori Chicken (Half)",
      category: "Tandoor",
      description: "Classic yogurt and Kashmiri chilli marinated chicken roasted in a clay tandoor with mint chutney.",
      price: Math.max(129, 169 + priceShift),
      isVeg: false,
      isBestseller: true,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.tandooriChicken
    },
    {
      id: `item_${restId}_lassi_coffee`,
      restaurantId: restId,
      name: "Chilled Sweet Malai Lassi & Cold Coffee",
      category: "Cafe",
      description: "Thick churned curd lassi infused with rosewater alongside chilled cafe frappe.",
      price: 65,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.sweetLassi
    },
    {
      id: `item_${restId}_kulfi`,
      restaurantId: restId,
      name: "Kesar Pista Matka Kulfi",
      category: "Desserts",
      description: "Slow-reduced milk kulfi in an earthen pot topped with saffron strands and pistachios.",
      price: 49,
      isVeg: true,
      isBestseller: false,
      isAvailable: true,
      rating: 4.8,
      imageUrl: FOOD_IMAGES.matkaKulfi
    }
  ];
}
const CORE_STARTER_BUNDLES = [
  {
    restaurant: {
      id: "rest_meghana_indiranagar",
      name: "Nizam Handi & Biryani House",
      city: "Bengaluru",
      locality: "Indiranagar",
      cuisines: "Biryani, North Indian, Tandoor, Meals, Desserts",
      rating: 4.6,
      ratingCount: 4280,
      deliveryTimeMins: 26,
      costForTwo: 300,
      distanceKm: 1.8,
      offerText: "50% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.biryani,
      featuredDish: "Hyderabadi Chicken Dum Biryani",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_meghana_indiranagar", "Hyderabadi", 0)
  },
  {
    restaurant: {
      id: "rest_forno_indiranagar",
      name: "Forno 485 Wood-Fired Pizzeria",
      city: "Bengaluru",
      locality: "Indiranagar",
      cuisines: "Pizza, Burgers, Cafe, Desserts",
      rating: 4.5,
      ratingCount: 1940,
      deliveryTimeMins: 28,
      costForTwo: 280,
      distanceKm: 2.1,
      offerText: "\u20B950 OFF above \u20B9199",
      imageUrl: FOOD_IMAGES.pizza,
      featuredDish: "Double Cheese Margherita & Onion Pizza",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalPizzeriaMenu("rest_forno_indiranagar", 0)
  },
  {
    restaurant: {
      id: "rest_dakshin_koramangala",
      name: "Dakshin Darshini & Tiffin Room",
      city: "Bengaluru",
      locality: "Koramangala",
      cuisines: "South Indian, Meals, Cafe, Desserts",
      rating: 4.7,
      ratingCount: 6120,
      deliveryTimeMins: 19,
      costForTwo: 180,
      distanceKm: 1.4,
      offerText: "Flat 20% OFF on Tiffins",
      imageUrl: FOOD_IMAGES.dosa,
      featuredDish: "Mysore Ghee Roast Masala Dosa",
      isPureVeg: true,
      isOpen: true
    },
    menuItems: buildUniversalTiffinCafeMenu("rest_dakshin_koramangala", "Udupi", 0)
  },
  {
    restaurant: {
      id: "rest_hsr_wok",
      name: "Nori & Wok Asian Kitchen",
      city: "Bengaluru",
      locality: "HSR Layout",
      cuisines: "Chinese, Sushi, Cafe, Desserts",
      rating: 4.4,
      ratingCount: 1580,
      deliveryTimeMins: 24,
      costForTwo: 280,
      distanceKm: 2.3,
      offerText: "Free Veg Momos above \u20B9249",
      imageUrl: FOOD_IMAGES.sushi,
      featuredDish: "Burnt Chilli Noodles & Salmon Sushi",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalWokMenu("rest_hsr_wok", "Tokyo", 0)
  },
  {
    restaurant: {
      id: "rest_bandra_burger",
      name: "Pali Hill Pizzeria & Smash",
      city: "Mumbai",
      locality: "Bandra West",
      cuisines: "Pizza, Burgers, Cafe, Desserts",
      rating: 4.6,
      ratingCount: 3420,
      deliveryTimeMins: 23,
      costForTwo: 260,
      distanceKm: 1.5,
      offerText: "30% OFF up to \u20B975",
      imageUrl: FOOD_IMAGES.burger,
      featuredDish: "Double Cheese & Mushroom Pizza",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalPizzeriaMenu("rest_bandra_burger", 0)
  },
  {
    restaurant: {
      id: "rest_parel_curry",
      name: "Copper Tandoor & Thali Co.",
      city: "Mumbai",
      locality: "Lower Parel",
      cuisines: "North Indian, Tandoor, Biryani, Meals, Desserts",
      rating: 4.7,
      ratingCount: 2890,
      deliveryTimeMins: 25,
      costForTwo: 300,
      distanceKm: 2.2,
      offerText: "Flat \u20B950 OFF on Thalis",
      imageUrl: FOOD_IMAGES.butterChicken,
      featuredDish: "Copper Handi Butter Chicken",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_parel_curry", "Bombay", 5)
  },
  {
    restaurant: {
      id: "rest_cp_mughlai",
      name: "Dilli Darbar Heritage Kitchen",
      city: "Delhi NCR",
      locality: "Connaught Place",
      cuisines: "North Indian, Tandoor, Biryani, Meals, Desserts",
      rating: 4.8,
      ratingCount: 7450,
      deliveryTimeMins: 21,
      costForTwo: 290,
      distanceKm: 1.6,
      offerText: "40% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.thali,
      featuredDish: "Shahi Purani Dilli Thali",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_cp_mughlai", "Purani Dilli", 0)
  },
  {
    restaurant: {
      id: "rest_cyber_tokyo",
      name: "Kuro Bowl & Sushi Bar",
      city: "Delhi NCR",
      locality: "Cyber Hub, Gurugram",
      cuisines: "Sushi, Chinese, Cafe, Desserts",
      rating: 4.6,
      ratingCount: 2340,
      deliveryTimeMins: 26,
      costForTwo: 320,
      distanceKm: 2.7,
      offerText: "20% OFF on Asian Bowls",
      imageUrl: FOOD_IMAGES.noodles,
      featuredDish: "Chilli Garlic Noodles & Sushi",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalWokMenu("rest_cyber_tokyo", "NCR", 5)
  },
  {
    restaurant: {
      id: "rest_jubilee_bawarchi",
      name: "Deccan Claypot Biryani",
      city: "Hyderabad",
      locality: "Jubilee Hills",
      cuisines: "Biryani, North Indian, Tandoor, Meals, Desserts",
      rating: 4.8,
      ratingCount: 8420,
      deliveryTimeMins: 22,
      costForTwo: 260,
      distanceKm: 1.2,
      offerText: "50% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.biryani,
      featuredDish: "Kacchi Dum Handi Biryani",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_jubilee_bawarchi", "Deccan", 0)
  },
  {
    restaurant: {
      id: "rest_banjara_cafe",
      name: "Roast & Oven Craft Pizzeria",
      city: "Hyderabad",
      locality: "Banjara Hills",
      cuisines: "Pizza, Burgers, Cafe, Desserts",
      rating: 4.5,
      ratingCount: 1870,
      deliveryTimeMins: 24,
      costForTwo: 250,
      distanceKm: 2,
      offerText: "Free Cold Brew above \u20B9199",
      imageUrl: FOOD_IMAGES.coldCoffee,
      featuredDish: "Double Cheese & Onion Pizza",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalPizzeriaMenu("rest_banjara_cafe", 0)
  },
  {
    restaurant: {
      id: "rest_pune_kp",
      name: "Banyan Courtyard Tiffin & Cafe",
      city: "Pune",
      locality: "Koregaon Park",
      cuisines: "South Indian, Meals, Cafe, Desserts",
      rating: 4.7,
      ratingCount: 3120,
      deliveryTimeMins: 23,
      costForTwo: 210,
      distanceKm: 1.7,
      offerText: "30% OFF up to \u20B975",
      imageUrl: FOOD_IMAGES.paneerTikka,
      featuredDish: "Double Cheese Paneer Dosa & Coffee",
      isPureVeg: true,
      isOpen: true
    },
    menuItems: buildUniversalTiffinCafeMenu("rest_pune_kp", "Poona", 0)
  },
  {
    restaurant: {
      id: "rest_jaipur_cscheme",
      name: "Rajwada Rasoi & Thali Mahal",
      city: "Jaipur",
      locality: "C-Scheme",
      cuisines: "North Indian, Tandoor, Biryani, Meals, Desserts",
      rating: 4.8,
      ratingCount: 4510,
      deliveryTimeMins: 24,
      costForTwo: 260,
      distanceKm: 1.9,
      offerText: "40% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.thali,
      featuredDish: "Royal Rajputana Maharaja Thali",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_jaipur_cscheme", "Rajwada", 0)
  },
  {
    restaurant: {
      id: "rest_chennai_adyar",
      name: "Mylapore Spice & Tiffin Co.",
      city: "Chennai",
      locality: "Adyar",
      cuisines: "South Indian, Meals, Cafe, Desserts",
      rating: 4.7,
      ratingCount: 5190,
      deliveryTimeMins: 20,
      costForTwo: 170,
      distanceKm: 1.3,
      offerText: "Flat \u20B940 OFF above \u20B9149",
      imageUrl: FOOD_IMAGES.dosa,
      featuredDish: "Madras Ghee Roast Masala Dosa",
      isPureVeg: true,
      isOpen: true
    },
    menuItems: buildUniversalTiffinCafeMenu("rest_chennai_adyar", "Madras", 0)
  },
  {
    restaurant: {
      id: "rest_kolkata_parkstreet",
      name: "Park Street Heritage Grill",
      city: "Kolkata",
      locality: "Park Street",
      cuisines: "Biryani, North Indian, Tandoor, Meals, Desserts",
      rating: 4.7,
      ratingCount: 5980,
      deliveryTimeMins: 24,
      costForTwo: 280,
      distanceKm: 1.6,
      offerText: "50% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.biryani,
      featuredDish: "Calcutta Saffron Dum Biryani",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_kolkata_parkstreet", "Calcutta", 0)
  },
  {
    restaurant: {
      id: "rest_ahmedabad_sghighway",
      name: "Sabarmati Heritage Tiffin & Thali",
      city: "Ahmedabad",
      locality: "SG Highway",
      cuisines: "South Indian, Meals, Cafe, Desserts",
      rating: 4.6,
      ratingCount: 3890,
      deliveryTimeMins: 22,
      costForTwo: 200,
      distanceKm: 2,
      offerText: "25% OFF on Family Meals",
      imageUrl: FOOD_IMAGES.thali,
      featuredDish: "Grand Sabarmati Vegetarian Thali",
      isPureVeg: true,
      isOpen: true
    },
    menuItems: buildUniversalTiffinCafeMenu("rest_ahmedabad_sghighway", "Sabarmati", 0)
  },
  {
    restaurant: {
      id: "rest_chandigarh_sec17",
      name: "Shivalik Tandoor & Biryani House",
      city: "Chandigarh",
      locality: "Sector 17",
      cuisines: "North Indian, Tandoor, Biryani, Meals, Desserts",
      rating: 4.6,
      ratingCount: 2760,
      deliveryTimeMins: 21,
      costForTwo: 270,
      distanceKm: 1.5,
      offerText: "\u20B950 OFF above \u20B9199",
      imageUrl: FOOD_IMAGES.butterChicken,
      featuredDish: "Tandoori Butter Chicken & Naan",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_chandigarh_sec17", "Punjabi", 0)
  },
  {
    restaurant: {
      id: "rest_lucknow_hazratganj",
      name: "Nawab Dastarkhwan Awadhi Kitchen",
      city: "Lucknow",
      locality: "Hazratganj",
      cuisines: "Biryani, North Indian, Tandoor, Meals, Desserts",
      rating: 4.8,
      ratingCount: 4920,
      deliveryTimeMins: 23,
      costForTwo: 260,
      distanceKm: 1.4,
      offerText: "40% OFF up to \u20B980",
      imageUrl: FOOD_IMAGES.biryani,
      featuredDish: "Lucknowi Awadhi Dum Biryani",
      isPureVeg: false,
      isOpen: true
    },
    menuItems: buildUniversalIndianMenu("rest_lucknow_hazratganj", "Awadhi", 0)
  },
  {
    restaurant: {
      id: "rest_kochi_fortkochi",
      name: "Malabar Harbour Tiffin & Cafe",
      city: "Kochi",
      locality: "Fort Kochi",
      cuisines: "South Indian, Meals, Cafe, Desserts",
      rating: 4.7,
      ratingCount: 2430,
      deliveryTimeMins: 25,
      costForTwo: 220,
      distanceKm: 1.9,
      offerText: "Free Filter Brew above \u20B9179",
      imageUrl: FOOD_IMAGES.dosa,
      featuredDish: "Malabar Pepper Roast Dosa",
      isPureVeg: true,
      isOpen: true
    },
    menuItems: buildUniversalTiffinCafeMenu("rest_kochi_fortkochi", "Malabar", 0)
  }
];
const REGIONAL_KITCHEN_NAMES = {
  Bengaluru: {
    heritage: "Namma Tandoor & Biryani",
    tiffin: "Vidyarthi Tiffin & Brew",
    pizzeria: "Church Street Cheese Pizzeria",
    wok: "Indiranagar Wok & Momos",
    dhaba: "Whitefield Highway Dhaba & Burgers"
  },
  Mumbai: {
    heritage: "Marine Drive Biryani Co.",
    tiffin: "Matunga Tiffin & Kaapi",
    pizzeria: "Colaba Wood-Fired Pizzeria",
    wok: "Andheri Wok, Noodles & Sushi",
    dhaba: "Powai Desi Dhaba & Smash"
  },
  "Delhi NCR": {
    heritage: "Saffron Mughal Handi",
    tiffin: "Janpath Dosa & Coffee House",
    pizzeria: "Hauz Khas Double Cheese Pizzeria",
    wok: "Saket Wok & Himalayan Momos",
    dhaba: "GT Road Desi Dhaba & Burgers"
  },
  Hyderabad: {
    heritage: "Charminar Royal Handi",
    tiffin: "Madhapur Tiffin & Cafe",
    pizzeria: "Gachibowli Cheese Pizzeria",
    wok: "Jubilee Wok & Sushi House",
    dhaba: "Banjara Dhaba & Burger Co."
  },
  Shimla: {
    heritage: "Pahadi Heritage Biryani & Grill",
    tiffin: "Mall Road Tiffin & Bakery",
    pizzeria: "Ridge Wood-Fired Pizzeria",
    wok: "Sanjauli Himalayan Momos & Wok",
    dhaba: "Kufri Highway Dhaba & Burgers",
    pahadi: "Shimla Pinegrove Dham & Rasoi",
    bakery: "Narkanda Orchard Cheese Pizzeria",
    tandoor: "Mashobra Cedar Charcoal Tandoor",
    bistro: "Chotta Shimla Pure Veg Tiffin Cafe"
  },
  Kangra: {
    heritage: "Dhauladhar Royal Biryani & Tandoor",
    tiffin: "McLeod Ganj Tiffin & Coffee House",
    pizzeria: "Palampur Cheese & Mushroom Pizzeria",
    wok: "Bir Billing Tibetan Momos & Wok",
    dhaba: "Kangra Valley Desi Dhaba & Burgers",
    pahadi: "Pragpur Heritage Pahadi Rasoi",
    bakery: "Baijnath Mountain Bakehouse & Pizza",
    tandoor: "Dharamshala Charcoal Tandoori Haveli",
    bistro: "Palampur Tea Estate Pure Veg Cafe"
  },
  Kullu: {
    heritage: "Beas Valley Biryani & Tandoor",
    tiffin: "Old Manali Cafe & Tiffin House",
    pizzeria: "Kasol Wood-Fired Cheese Pizzeria",
    wok: "Manali Himalayan Momos & Sushi",
    dhaba: "Naggar Road Mountain Dhaba & Burgers",
    pahadi: "Vashisht Pahadi Siddu & Dham Kitchen",
    bakery: "Tosh Valley Stone-Oven Pizzeria",
    tandoor: "Bhuntar Pinewood Tandoor & Grill",
    bistro: "Jibhi Creek Pure Veg Mountain Cafe"
  },
  Mandi: {
    heritage: "Chhoti Kashi Royal Biryani & Tandoor",
    tiffin: "Seri Bazar Pure Veg Tiffin & Cafe",
    pizzeria: "Sundernagar Double Cheese Pizzeria",
    wok: "Ner Chowk Momos & Wok Express",
    dhaba: "Pandoh Highway Dhaba & Burgers",
    pahadi: "Barot Valley Trout & Pahadi Rasoi",
    bakery: "Jogindernagar Hill Crust Pizzeria",
    tandoor: "Rewalsar Lake Charcoal Tandoor",
    bistro: "Karsog Orchard Pure Veg Tiffin"
  },
  Solan: {
    heritage: "Solan Royal Biryani & Tandoor",
    tiffin: "Kasauli Heritage Tiffin & Bakery",
    pizzeria: "Barog Pine Wood-Fired Pizzeria",
    wok: "Baddi Wok, Momos & Sushi House",
    dhaba: "Parwanoo Timber Trail Dhaba & Burgers",
    pahadi: "Chail Deodar Pahadi Dham & Rasoi",
    bakery: "Mall Road Solan Mushroom Pizzeria",
    tandoor: "Nalagarh Fort Tandoor & Grill",
    bistro: "Arki Valley Pure Veg Tiffin Cafe"
  },
  Hamirpur: {
    heritage: "Hamirpur Royal Biryani & Tandoor",
    tiffin: "Gandhi Chowk Pure Veg Tiffin",
    pizzeria: "Nadaun Double Cheese Pizzeria",
    wok: "Sujanpur Momos & Asian Wok",
    dhaba: "Barsar Highway Dhaba & Burgers",
    pahadi: "Deotsidh Pahadi Rasoi & Thali",
    bakery: "Bhoranj Stone-Baked Cheese Pizza",
    tandoor: "Beas Bank Charcoal Tandoor",
    bistro: "Nadaun Riverside Pure Veg Cafe"
  },
  Una: {
    heritage: "Una Royal Biryani & Tandoor",
    tiffin: "Una Town Pure Veg Tiffin & Cafe",
    pizzeria: "Amb Double Cheese Pizzeria",
    wok: "Gagret Wok, Noodles & Momos",
    dhaba: "Chintpurni Yatri Dhaba & Burgers",
    pahadi: "Bangana Swan Valley Pahadi Rasoi",
    bakery: "Haroli Craft Cheese Pizzeria",
    tandoor: "Mehatpur Gateway Tandoor & Grill",
    bistro: "Chintpurni Pure Veg Bhog & Dosa"
  },
  "Bilaspur (HP)": {
    heritage: "Gobind Sagar Royal Biryani & Grill",
    tiffin: "Bilaspur New Town Pure Veg Tiffin",
    pizzeria: "Ghumarwin Double Cheese Pizzeria",
    wok: "Swarghat Himalayan Momos & Wok",
    dhaba: "Barmana Highway Dhaba & Burgers",
    pahadi: "Jhandutta Kahluri Pahadi Rasoi",
    bakery: "Naina Devi Hilltop Cheese Pizzeria",
    tandoor: "Lakefront Charcoal Tandoor Haveli",
    bistro: "Naina Devi Pure Veg Tiffin Cafe"
  },
  Chamba: {
    heritage: "Ravi Valley Royal Biryani & Tandoor",
    tiffin: "Dalhousie Mall Pure Veg Tiffin & Cafe",
    pizzeria: "Khajjiar Meadow Wood-Fired Pizzeria",
    wok: "Chaugan Tibetan Momos & Wok",
    dhaba: "Banikhet Mountain Dhaba & Burgers",
    pahadi: "Bharmour Chamba Madra & Pahadi Rasoi",
    bakery: "Dalhousie Colonial Bakery & Pizza",
    tandoor: "Chamba Charcoal Tandoor & Kebabs",
    bistro: "Tissa Valley Pure Veg Cafe & Dosa"
  },
  Sirmaur: {
    heritage: "Nahan Royal Biryani & Tandoor",
    tiffin: "Paonta Sahib Pure Veg Tiffin & Cafe",
    pizzeria: "Rajgarh Peach Valley Cheese Pizzeria",
    wok: "Renukaji Momos & Himalayan Wok",
    dhaba: "Sarahan Hilltop Dhaba & Burgers",
    pahadi: "Dadahu Renuka Pahadi Dham & Rasoi",
    bakery: "Nahan Ridge Mountain Bakery & Pizza",
    tandoor: "Paonta Sahib Charcoal Tandoor & Grill",
    bistro: "Rajgarh Valley Pure Veg Cafe"
  },
  Kinnaur: {
    heritage: "Baspa Royal Biryani & Tandoor",
    tiffin: "Reckong Peo Pure Veg Tiffin & Cafe",
    pizzeria: "Kalpa Apple Orchard Cheese Pizzeria",
    wok: "Sangla Tibetan Momos & Thukpa Wok",
    dhaba: "Chitkul Last Village Dhaba & Burgers",
    pahadi: "Nichar Kinnauri Pahadi Rasoi",
    bakery: "Kalpa Himalayan Bakery & Pizza",
    tandoor: "Kinner Kailash Charcoal Tandoor",
    bistro: "Nako Lake Pure Veg Cafe & Tiffin"
  },
  "Lahaul & Spiti": {
    heritage: "Spiti Royal Biryani & Tandoor",
    tiffin: "Kaza High-Altitude Pure Veg Tiffin",
    pizzeria: "Sissu Waterfall Cheese Pizzeria",
    wok: "Keylong Tibetan Momos & Wok",
    dhaba: "Jispa Chandra River Dhaba & Burgers",
    pahadi: "Tabo Monastery Pahadi Rasoi & Thali",
    bakery: "Kaza Sourdough & Cheese Pizzeria",
    tandoor: "Udaipur Valley Charcoal Tandoor",
    bistro: "Kibber Sky Pure Veg Cafe & Momos"
  }
};
function generateAllIndiaSeedCatalog() {
  const bundles = [...CORE_STARTER_BUNDLES];
  const existingByCity = /* @__PURE__ */ new Map();
  for (const b of bundles) {
    const arr = existingByCity.get(b.restaurant.city) || [];
    arr.push(b);
    existingByCity.set(b.restaurant.city, arr);
  }
  CITIES_CONFIG.forEach((cityCfg, cityIdx) => {
    const cityExisting = existingByCity.get(cityCfg.city) || [];
    const locs = cityCfg.localities;
    const shortRegion = cityCfg.city.split(" ")[0].replace(/[(),]/g, "");
    const customNames = REGIONAL_KITCHEN_NAMES[cityCfg.city];
    const names = {
      heritage: customNames?.heritage || `${shortRegion} Royal Biryani & Tandoor`,
      tiffin: customNames?.tiffin || `${shortRegion} Pure Veg Tiffin & Cafe`,
      pizzeria: customNames?.pizzeria || `${shortRegion} Double Cheese Pizzeria`,
      wok: customNames?.wok || `${shortRegion} Wok, Momos & Sushi`,
      dhaba: customNames?.dhaba || `${shortRegion} Desi Dhaba & Burgers`,
      pahadi: customNames?.pahadi || `${shortRegion} Pahadi Rasoi & Dham`,
      bakery: customNames?.bakery || `${shortRegion} Mountain Bakehouse & Pizzeria`,
      tandoor: customNames?.tandoor || `${shortRegion} Cedar Charcoal Tandoor`,
      bistro: customNames?.bistro || `${shortRegion} Valley Pure Veg Cafe`
    };
    const slug = makeSlug(cityCfg.city);
    const priceShift = cityIdx % 3 * 5;
    const hasArchetype = (keyword) => cityExisting.some(
      (b) => b.restaurant.cuisines.toLowerCase().includes(keyword.toLowerCase())
    );
    let cityCount = cityExisting.length;
    const pushBundle = (bundle) => {
      bundles.push(bundle);
      cityCount += 1;
    };
    if (!hasArchetype("biryani") || cityCount < 5) {
      const restId = `rest_${slug}_heritage`;
      if (!bundles.some((b) => b.restaurant.id === restId)) {
        const loc = locs[0];
        pushBundle({
          restaurant: {
            id: restId,
            name: names.heritage,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "Biryani, North Indian, Tandoor, Meals, Desserts",
            rating: Number((4.5 + cityIdx % 4 * 0.1).toFixed(1)),
            ratingCount: 1420 + cityIdx * 65,
            deliveryTimeMins: 21 + cityIdx % 6,
            costForTwo: 260 + cityIdx % 3 * 20,
            distanceKm: Number((1.3 + cityIdx % 5 * 0.3).toFixed(1)),
            offerText: "50% OFF up to \u20B980",
            imageUrl: FOOD_IMAGES.biryani,
            featuredDish: `${shortRegion} Royal Chicken Dum Biryani`,
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalIndianMenu(restId, shortRegion, priceShift)
        });
      }
    }
    const hasPureVeg = cityExisting.some((b) => b.restaurant.isPureVeg);
    if (!hasArchetype("south indian") || !hasPureVeg || cityCount < 5) {
      const restId = `rest_${slug}_tiffin`;
      if (!bundles.some((b) => b.restaurant.id === restId)) {
        const loc = locs[1 % locs.length];
        pushBundle({
          restaurant: {
            id: restId,
            name: names.tiffin,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "South Indian, Meals, Cafe, Desserts",
            rating: Number((4.6 + cityIdx % 3 * 0.1).toFixed(1)),
            ratingCount: 1650 + cityIdx * 55,
            deliveryTimeMins: 19 + cityIdx % 5,
            costForTwo: 170 + cityIdx % 3 * 20,
            distanceKm: Number((1.1 + cityIdx % 4 * 0.3).toFixed(1)),
            offerText: "Flat 20% OFF on Tiffins & Brews",
            imageUrl: FOOD_IMAGES.dosa,
            featuredDish: "Double Cheese & Ghee Masala Dosa",
            isPureVeg: true,
            isOpen: true
          },
          menuItems: buildUniversalTiffinCafeMenu(restId, shortRegion, priceShift)
        });
      }
    }
    if (!hasArchetype("pizza") || cityCount < 5) {
      const restId = `rest_${slug}_pizzeria`;
      if (!bundles.some((b) => b.restaurant.id === restId)) {
        const loc = locs[2 % locs.length];
        pushBundle({
          restaurant: {
            id: restId,
            name: names.pizzeria,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "Pizza, Burgers, Cafe, Desserts",
            rating: Number((4.5 + cityIdx % 4 * 0.1).toFixed(1)),
            ratingCount: 1290 + cityIdx * 45,
            deliveryTimeMins: 22 + cityIdx % 5,
            costForTwo: 240 + cityIdx % 3 * 20,
            distanceKm: Number((1.5 + cityIdx % 4 * 0.3).toFixed(1)),
            offerText: "\u20B940 OFF on Double Cheese & Onion Pizzas",
            imageUrl: FOOD_IMAGES.pizza,
            featuredDish: "Double Cheese, Onion & Mushroom Pizzas",
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalPizzeriaMenu(restId, priceShift)
        });
      }
    }
    if (!hasArchetype("chinese") || !hasArchetype("sushi") || cityCount < 5) {
      const restId = `rest_${slug}_wok`;
      if (!bundles.some((b) => b.restaurant.id === restId)) {
        const loc = locs[3 % locs.length];
        pushBundle({
          restaurant: {
            id: restId,
            name: names.wok,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "Chinese, Sushi, Cafe, Desserts",
            rating: Number((4.4 + cityIdx % 4 * 0.1).toFixed(1)),
            ratingCount: 1120 + cityIdx * 40,
            deliveryTimeMins: 24 + cityIdx % 5,
            costForTwo: 240 + cityIdx % 3 * 20,
            distanceKm: Number((1.7 + cityIdx % 5 * 0.3).toFixed(1)),
            offerText: "Free Veg Momos above \u20B9199",
            imageUrl: FOOD_IMAGES.noodles,
            featuredDish: "Schezwan Noodles, Momos & Sushi",
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalWokMenu(restId, shortRegion, priceShift)
        });
      }
    }
    const restDhabaId = `rest_${slug}_dhaba`;
    if (!bundles.some((b) => b.restaurant.id === restDhabaId) && (cityCount < 5 || !hasArchetype("burgers"))) {
      const loc = locs[4 % locs.length];
      pushBundle({
        restaurant: {
          id: restDhabaId,
          name: names.dhaba,
          city: cityCfg.city,
          locality: loc.name,
          cuisines: "North Indian, Burgers, Pizza, Tandoor, Desserts",
          rating: Number((4.5 + (cityIdx + 1) % 4 * 0.1).toFixed(1)),
          ratingCount: 1540 + cityIdx * 50,
          deliveryTimeMins: 20 + cityIdx % 6,
          costForTwo: 210 + cityIdx % 3 * 20,
          distanceKm: Number((1.4 + cityIdx % 5 * 0.3).toFixed(1)),
          offerText: "30% OFF up to \u20B960",
          imageUrl: FOOD_IMAGES.burger,
          featuredDish: "Crispy Burgers, Kulcha & Onion Pizza",
          isPureVeg: false,
          isOpen: true
        },
        menuItems: buildUniversalDhabaMenu(restDhabaId, shortRegion, priceShift)
      });
    }
    if (cityCfg.state === "Himachal Pradesh") {
      const restPahadiId = `rest_${slug}_pahadi`;
      if (!bundles.some((b) => b.restaurant.id === restPahadiId)) {
        const loc = locs[5 % locs.length];
        pushBundle({
          restaurant: {
            id: restPahadiId,
            name: names.pahadi,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "North Indian, Meals, Biryani, Tandoor, Desserts",
            rating: Number((4.6 + cityIdx % 3 * 0.1).toFixed(1)),
            ratingCount: 1280 + cityIdx * 35,
            deliveryTimeMins: 20 + cityIdx % 5,
            costForTwo: 240,
            distanceKm: Number((1.2 + cityIdx % 4 * 0.2).toFixed(1)),
            offerText: "Flat \u20B940 OFF on Pahadi Thalis",
            imageUrl: FOOD_IMAGES.thali,
            featuredDish: `${shortRegion} Dham Thali & Rajma Chawal`,
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalIndianMenu(restPahadiId, "Pahadi", priceShift)
        });
      }
      const restBakeryId = `rest_${slug}_bakery`;
      if (!bundles.some((b) => b.restaurant.id === restBakeryId)) {
        const loc = locs[6 % locs.length];
        pushBundle({
          restaurant: {
            id: restBakeryId,
            name: names.bakery,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "Pizza, Burgers, Cafe, Desserts",
            rating: Number((4.6 + (cityIdx + 1) % 3 * 0.1).toFixed(1)),
            ratingCount: 1140 + cityIdx * 30,
            deliveryTimeMins: 22 + cityIdx % 4,
            costForTwo: 230,
            distanceKm: Number((1.5 + cityIdx % 4 * 0.2).toFixed(1)),
            offerText: "Double Cheese Pizza starting \u20B9129",
            imageUrl: FOOD_IMAGES.pizza,
            featuredDish: "Double Cheese, Onion & Mushroom Pizzas",
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalPizzeriaMenu(restBakeryId, priceShift)
        });
      }
      const restTandoorId = `rest_${slug}_tandoor`;
      if (!bundles.some((b) => b.restaurant.id === restTandoorId)) {
        const loc = locs[7 % locs.length];
        pushBundle({
          restaurant: {
            id: restTandoorId,
            name: names.tandoor,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "Tandoor, North Indian, Biryani, Desserts",
            rating: Number((4.5 + (cityIdx + 2) % 4 * 0.1).toFixed(1)),
            ratingCount: 1360 + cityIdx * 40,
            deliveryTimeMins: 21 + cityIdx % 5,
            costForTwo: 260,
            distanceKm: Number((1.4 + cityIdx % 5 * 0.2).toFixed(1)),
            offerText: "35% OFF on Tandoor Platters",
            imageUrl: FOOD_IMAGES.paneerTikka,
            featuredDish: "Smoky Paneer Tikka & Butter Chicken",
            isPureVeg: false,
            isOpen: true
          },
          menuItems: buildUniversalIndianMenu(restTandoorId, shortRegion, priceShift)
        });
      }
      const restBistroId = `rest_${slug}_bistro`;
      if (!bundles.some((b) => b.restaurant.id === restBistroId)) {
        const loc = locs[8 % locs.length];
        pushBundle({
          restaurant: {
            id: restBistroId,
            name: names.bistro,
            city: cityCfg.city,
            locality: loc.name,
            cuisines: "South Indian, Cafe, Meals, Desserts",
            rating: Number((4.7 + cityIdx % 3 * 0.1).toFixed(1)),
            ratingCount: 1490 + cityIdx * 35,
            deliveryTimeMins: 18 + cityIdx % 4,
            costForTwo: 180,
            distanceKm: Number((1.1 + cityIdx % 4 * 0.2).toFixed(1)),
            offerText: "Budget Combos from \u20B959",
            imageUrl: FOOD_IMAGES.coldCoffee,
            featuredDish: "Rajma Bowl, Dosa & Iced Coffee",
            isPureVeg: true,
            isOpen: true
          },
          menuItems: buildUniversalTiffinCafeMenu(restBistroId, shortRegion, priceShift)
        });
      }
    }
  });
  const locCoordLookup = /* @__PURE__ */ new Map();
  const cityDefaultLookup = /* @__PURE__ */ new Map();
  for (const cfg of CITIES_CONFIG) {
    if (cfg.localities[0]) {
      cityDefaultLookup.set(cfg.city.toLowerCase(), {
        lat: cfg.localities[0].lat,
        lng: cfg.localities[0].lng
      });
    }
    for (const loc of cfg.localities) {
      locCoordLookup.set(`${cfg.city.toLowerCase()}::${loc.name.toLowerCase()}`, {
        lat: loc.lat,
        lng: loc.lng
      });
    }
  }
  for (const bundle of bundles) {
    const r = bundle.restaurant;
    if (!r.email) {
      r.email = buildDefaultRestaurantEmail(r);
    }
    if (!r.accountEmail) {
      r.accountEmail = r.email;
    }
    if (typeof r.lat === "number" && typeof r.lng === "number") continue;
    const base = locCoordLookup.get(`${r.city.toLowerCase()}::${r.locality.toLowerCase()}`) || cityDefaultLookup.get(r.city.toLowerCase()) || { lat: 28.6139, lng: 77.209 };
    let hash = 2166136261;
    for (let i = 0; i < r.id.length; i++) {
      hash ^= r.id.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const uhash = hash >>> 0;
    const angle = uhash % 360 * Math.PI / 180;
    const distKm = 0.65 + (uhash >>> 8) % 265 / 100;
    const latDegPerKm = 1 / 110.574;
    const lngDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos(base.lat * Math.PI / 180)));
    r.lat = Number((base.lat + Math.sin(angle) * distKm * latDegPerKm).toFixed(6));
    r.lng = Number((base.lng + Math.cos(angle) * distKm * lngDegPerKm).toFixed(6));
    r.distanceKm = Number(distKm.toFixed(1));
  }
  return bundles;
}
const SEED_CATALOG = generateAllIndiaSeedCatalog();
const PREBUILT_MENU_BY_REST_ID = new Map(
  SEED_CATALOG.map((b) => [b.restaurant.id, b.menuItems])
);
const HYPERLOCAL_ARCHETYPES = [
  {
    suffix: "pizzeria",
    titleSuffix: "Cheese & Wood-Fired Pizzeria",
    cuisines: "Pizza, Burgers, Cafe, Desserts",
    featuredDish: "Double Cheese, Onion & Mushroom Pizzas",
    imageUrl: FOOD_IMAGES.pizza,
    offerText: "\u20B940 OFF on Double Cheese & Onion Pizzas",
    costForTwo: 229,
    isPureVeg: false,
    distKm: 0.8,
    bearingDeg: 38,
    rating: 4.7
  },
  {
    suffix: "tiffin",
    titleSuffix: "Pure Veg Tiffin & Cafe",
    cuisines: "South Indian, Meals, Cafe, Desserts",
    featuredDish: "Masala Dosa, Rajma Chawal & Cold Coffee",
    imageUrl: FOOD_IMAGES.dosa,
    offerText: "Budget Combos from \u20B959",
    costForTwo: 169,
    isPureVeg: true,
    distKm: 1.4,
    bearingDeg: 132,
    rating: 4.6
  },
  {
    suffix: "pahadi",
    titleSuffix: "Rasoi & Thali Kitchen",
    cuisines: "North Indian, Meals, Biryani, Tandoor, Desserts",
    featuredDish: "Special Thali, Kadai Paneer & Dum Biryani",
    imageUrl: FOOD_IMAGES.thali,
    offerText: "Flat \u20B940 OFF on Thalis & Combos",
    costForTwo: 239,
    isPureVeg: false,
    distKm: 2.1,
    bearingDeg: 215,
    rating: 4.6
  },
  {
    suffix: "dhaba",
    titleSuffix: "Desi Dhaba & Burgers",
    cuisines: "North Indian, Burgers, Pizza, Tandoor, Desserts",
    featuredDish: "Crispy Burgers, Kulcha & Onion Pizza",
    imageUrl: FOOD_IMAGES.burger,
    offerText: "30% OFF up to \u20B960",
    costForTwo: 199,
    isPureVeg: false,
    distKm: 2.9,
    bearingDeg: 295,
    rating: 4.5
  },
  {
    suffix: "wok",
    titleSuffix: "Wok, Momos & Noodles",
    cuisines: "Chinese, Sushi, Cafe, Desserts",
    featuredDish: "Hakka Noodles, Veg Momos & Chilli Paneer",
    imageUrl: FOOD_IMAGES.noodles,
    offerText: "Free Veg Momos above \u20B9199",
    costForTwo: 219,
    isPureVeg: false,
    distKm: 3.6,
    bearingDeg: 82,
    rating: 4.5
  },
  {
    suffix: "heritage",
    titleSuffix: "Royal Biryani & Tandoor",
    cuisines: "Biryani, North Indian, Tandoor, Desserts",
    featuredDish: "Royal Dum Biryani & Paneer Tikka",
    imageUrl: FOOD_IMAGES.biryani,
    offerText: "50% OFF up to \u20B980",
    costForTwo: 249,
    isPureVeg: false,
    distKm: 4.3,
    bearingDeg: 174,
    rating: 4.6
  }
];
function calcHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => d * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function getSeedMenuForRestaurant(restaurantId, regionHint = "Local") {
  const prebuilt = PREBUILT_MENU_BY_REST_ID.get(restaurantId);
  if (prebuilt) return prebuilt;
  const cleanRegion = regionHint.split(",")[0].trim() || "Local";
  if (restaurantId.endsWith("_pizzeria") || restaurantId.endsWith("_bakery")) {
    return buildUniversalPizzeriaMenu(restaurantId, 0);
  }
  if (restaurantId.endsWith("_tiffin") || restaurantId.endsWith("_bistro")) {
    return buildUniversalTiffinCafeMenu(restaurantId, cleanRegion, 0);
  }
  if (restaurantId.endsWith("_wok")) {
    return buildUniversalWokMenu(restaurantId, cleanRegion, 0);
  }
  if (restaurantId.endsWith("_dhaba")) {
    return buildUniversalDhabaMenu(restaurantId, cleanRegion, 0);
  }
  return buildUniversalIndianMenu(restaurantId, cleanRegion, 0);
}
function buildNearbyLocalityKitchens(params) {
  const { city, locality, lat, lng, existingNearby, maxRadiusKm } = params;
  if (!locality || locality === "All Localities") return [];
  const targetCount = 6;
  const withinCurrentRadius = existingNearby.filter((r) => r.distanceKm <= maxRadiusKm);
  if (withinCurrentRadius.length >= targetCount) return [];
  const cleanLocality = locality.split(",")[0].trim() || city;
  const slugBase = makeSlug(cleanLocality).slice(0, 42) || "area";
  const latDegPerKm = 1 / 110.574;
  const lngDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
  const existingIds = new Set(existingNearby.map((r) => r.id));
  const generated = [];
  for (const arch of HYPERLOCAL_ARCHETYPES) {
    if (withinCurrentRadius.length + generated.length >= targetCount) break;
    const alreadyCovered = withinCurrentRadius.some(
      (r) => r.id.endsWith(`_${arch.suffix}`) && r.locality.toLowerCase() === locality.toLowerCase()
    );
    const id = `rest_loc_${slugBase}_${arch.suffix}`;
    if (alreadyCovered || existingIds.has(id)) continue;
    const clampedDist = Math.min(arch.distKm, Math.max(0.7, maxRadiusKm - 0.5));
    const rad = arch.bearingDeg * Math.PI / 180;
    const rLat = Number((lat + Math.sin(rad) * clampedDist * latDegPerKm).toFixed(6));
    const rLng = Number((lng + Math.cos(rad) * clampedDist * lngDegPerKm).toFixed(6));
    const actualDist = Number(Math.max(0.5, calcHaversineKm(lat, lng, rLat, rLng)).toFixed(1));
    const etaMins = Math.min(48, Math.max(15, Math.round(13 + actualDist * 3.1)));
    const generatedName = `${cleanLocality} ${arch.titleSuffix}`;
    const generatedEmail = buildDefaultRestaurantEmail({ id, name: generatedName });
    generated.push({
      id,
      ownerId: "platform_catalog",
      name: generatedName,
      email: generatedEmail,
      accountEmail: generatedEmail,
      city,
      locality,
      cuisines: arch.cuisines,
      rating: arch.rating,
      ratingCount: 640 + generated.length * 145,
      deliveryTimeMins: etaMins,
      costForTwo: arch.costForTwo,
      distanceKm: actualDist,
      offerText: arch.offerText,
      imageUrl: arch.imageUrl,
      featuredDish: arch.featuredDish,
      isPureVeg: arch.isPureVeg,
      isOpen: true,
      lat: rLat,
      lng: rLng
    });
  }
  return generated;
}
export {
  CITIES_CONFIG,
  CUISINE_CATEGORIES,
  FOOD_IMAGES,
  IMAGE_GALLERY_OPTIONS,
  LEGACY_GENERIC_FOOD_IMAGE_SET,
  SEED_CATALOG,
  VALID_FOOD_IMAGE_SET,
  buildDefaultRestaurantEmail,
  buildNearbyLocalityKitchens,
  getSeedMenuForRestaurant,
  resolveFoodImageUrl
};
