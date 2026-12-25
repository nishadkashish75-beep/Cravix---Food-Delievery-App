import { CITIES_CONFIG } from "./seedCatalog";

const RIDER_FIRST_NAMES = [
  "Aarav",
  "Vikram",
  "Rohan",
  "Karthik",
  "Imran",
  "Manpreet",
  "Deepak",
  "Suresh",
  "Arjun",
  "Nikhil",
  "Rahul",
  "Prashant",
  "Farhan",
  "Gaurav",
  "Harish",
  "Naveen",
  "Siddharth",
  "Tarun",
  "Yash",
  "Ankit",
  "Ravi",
  "Kunal",
  "Manoj",
  "Vivek",
  "Sameer",
  "Sumit",
  "Pankaj",
  "Nitin",
  "Rajesh",
  "Akash",
  "Tushar",
  "Mohit",
  "Sandeep",
  "Ashish",
  "Vinay",
  "Karan",
  "Aman",
  "Dev",
  "Varun",
  "Zaid"
];

const RIDER_LAST_NAMES = [
  "Sharma",
  "Verma",
  "Nair",
  "Reddy",
  "Khan",
  "Singh",
  "Deshmukh",
  "Iyer",
  "Yadav",
  "Joshi",
  "Patel",
  "Kulkarni",
  "Chauhan",
  "Mehta",
  "Thakur",
  "Bisht",
  "Bhat",
  "Das",
  "Sen",
  "Mishra",
  "Tiwari",
  "Gupta",
  "Rao",
  "Pillai",
  "Rana",
  "Malhotra",
  "Shetty",
  "Gowda",
  "Ansari",
  "Kaur"
];

const VEHICLE_TYPES = [
  "Motorcycle / Scooter",
  "Electric Two-Wheeler",
  "Motorcycle / Scooter",
  "Electric Two-Wheeler",
  "Bicycle"
];

function sanitizeFleetSlug(val, maxLen = 36) {
  return String(val || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
}

function fnv1aHash(str) {
  let hash = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function isSeededFleetPartner(partnerOrUid) {
  const uid = typeof partnerOrUid === "string" ? partnerOrUid : partnerOrUid?.uid || partnerOrUid?.id || "";
  return String(uid).startsWith("dp_seed_");
}

function buildDeliveryFleetSeed() {
  const partners = [];
  const usedUids = new Set();
  const baseTimestamp = "2026-12-01T12:00:00.000Z";
  let globalIdx = 0;

  for (const cityGroup of CITIES_CONFIG) {
    const citySlug = sanitizeFleetSlug(cityGroup.city, 22) || "city";
    const localities = Array.isArray(cityGroup.localities) ? cityGroup.localities : [];

    localities.forEach((loc, locIdx) => {
      const locSlug = sanitizeFleetSlug(loc.name, 28) || `loc_${locIdx}`;
      const slotsForLocality = locIdx === 0 ? 2 : 1;

      for (let slot = 0; slot < slotsForLocality; slot += 1) {
        const first = RIDER_FIRST_NAMES[(globalIdx * 7 + locIdx + slot) % RIDER_FIRST_NAMES.length];
        const last = RIDER_LAST_NAMES[(globalIdx * 11 + locIdx * 3 + slot) % RIDER_LAST_NAMES.length];
        const displayName = `${first} ${last}`;

        let uid = `dp_seed_${citySlug}_${locSlug}${slot > 0 ? `_${slot + 1}` : ""}`;
        if (uid.length > 96 || usedUids.has(uid)) {
          uid = `dp_seed_${citySlug.slice(0, 14)}_${fnv1aHash(`${cityGroup.city}|${loc.name}|${slot}`)}`;
        }
        usedUids.add(uid);

        // Spread riders around each locality coordinate within ~0.25 km - 0.9 km
        const angleRad = (((globalIdx * 67 + slot * 145) % 360) * Math.PI) / 180;
        const offsetDeg = 0.0022 + ((globalIdx + slot) % 5) * 0.0014;
        const lat = Number((Number(loc.lat) + Math.sin(angleRad) * offsetDeg).toFixed(6));
        const lng = Number((Number(loc.lng) + Math.cos(angleRad) * offsetDeg).toFixed(6));

        const phoneTail = String(10000000 + ((globalIdx * 7919 + slot * 104729) % 89999999)).padStart(8, "0");
        const phone = `+91 98${phoneTail.slice(0, 3)} ${phoneTail.slice(3)}`;
        const vehicleType = VEHICLE_TYPES[(globalIdx + slot) % VEHICLE_TYPES.length];

        partners.push({
          uid,
          displayName,
          phone,
          vehicleType,
          city: cityGroup.city,
          locality: loc.name,
          lat,
          lng,
          isOnline: true,
          isAvailable: true,
          activeOrderId: "",
          locationUpdatedAt: baseTimestamp
        });

        globalIdx += 1;
      }
    });
  }

  return partners;
}

const SEED_DELIVERY_FLEET = buildDeliveryFleetSeed();

export {
  SEED_DELIVERY_FLEET,
  buildDeliveryFleetSeed,
  isSeededFleetPartner
};
