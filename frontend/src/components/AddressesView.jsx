import { useMemo, useState } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { CITIES_CONFIG } from "../data/seedCatalog";
import { validateAddressInput } from "../utils/validation";
const AddressesView = ({
  user,
  addresses,
  currentLocation,
  onSignIn,
  onAddAddress,
  onDeleteAddress,
  onDeliverHere
}) => {
  const [label, setLabel] = useState("Home");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState(currentLocation.city);
  const [locality, setLocality] = useState(
    currentLocation.locality === "All Localities" ? CITIES_CONFIG[0].localities[0].name : currentLocation.locality
  );
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const cityLocalities = useMemo(() => {
    return CITIES_CONFIG.find((c) => c.city === city)?.localities || CITIES_CONFIG[0].localities;
  }, [city]);
  if (!user) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand/10 flex items-center justify-center">
          <MapPin className="w-7 h-7 text-brand" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Save your delivery addresses
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
          Sign in to save Home, Office, and favorite spots for one-tap checkout across cities.
        </p>
        <button
      type="button"
      onClick={onSignIn}
      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold cursor-pointer"
    >
          Login / Register
        </button>
      </div>;
  }
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    const err = validateAddressInput({ label, street, locality, city, phone });
    if (err) {
      setErrorMsg(err);
      return;
    }
    setSaving(true);
    try {
      await onAddAddress({
        label: label.trim(),
        street: street.trim(),
        locality,
        city,
        phone: phone.trim()
      });
      setStreet("");
      setPhone("");
    } catch (e2) {
      setErrorMsg(e2 instanceof Error ? e2.message : "Unable to save address.");
    } finally {
      setSaving(false);
    }
  };
  return <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Saved Places
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Manage your private delivery addresses for fast checkout and location-based restaurant discovery
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {
    /* Saved Address Cards */
  }
        <div className="lg:col-span-7 space-y-3">
          {addresses.length === 0 ? <div className="p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
              <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                No saved addresses yet
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Add your Home or Office address using the form to speed up checkout.
              </p>
            </div> : addresses.map((addr) => <div
    key={addr.id}
    className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
  >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-brand shrink-0" />
                    <span className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {addr.label}
                    </span>
                  </div>
                  <p className="text-sm text-neutral-700 dark:text-neutral-300">{addr.street}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {addr.locality}, {addr.city} · Phone: {addr.phone}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
    type="button"
    onClick={() => onDeliverHere({ city: addr.city, locality: addr.locality })}
    className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
                    Deliver Here
                  </button>
                  <button
    type="button"
    onClick={() => onDeleteAddress(addr.id)}
    aria-label={`Delete ${addr.label} address`}
    className="p-2 rounded-xl text-neutral-400 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>)}
        </div>

        {
    /* Add Address Form */
  }
        <form
    onSubmit={handleSubmit}
    className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
  >
          <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
            <Plus className="w-4 h-4 text-brand" />
            Add New Address
          </h2>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              Address Label
            </label>
            <div className="flex gap-2">
              {["Home", "Work", "Other"].map((preset) => <button
    key={preset}
    type="button"
    onClick={() => setLabel(preset)}
    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${label === preset ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"}`}
  >
                  {preset}
                </button>)}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                City
              </label>
              <select
    value={city}
    onChange={(e) => {
      const nextCity = e.target.value;
      setCity(nextCity);
      const firstLoc = CITIES_CONFIG.find((c) => c.city === nextCity)?.localities[0]?.name || "";
      setLocality(firstLoc);
    }}
    className="w-full px-3 py-2.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
  >
                {CITIES_CONFIG.map((c) => <option key={c.city} value={c.city}>
                    {c.city} ({c.state})
                  </option>)}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                Locality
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

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              Complete Street / Flat / Landmark
            </label>
            <input
    type="text"
    value={street}
    onChange={(e) => setStreet(e.target.value)}
    maxLength={200}
    placeholder="e.g., 402 Oakwood Residency, 100 Feet Road"
    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand"
  />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">
              Phone Number
            </label>
            <input
    type="tel"
    value={phone}
    onChange={(e) => setPhone(e.target.value)}
    maxLength={20}
    placeholder="e.g., 9876543210"
    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand"
  />
          </div>

          {errorMsg && <p className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-lg">
              {errorMsg}
            </p>}

          <button
    type="submit"
    disabled={saving}
    className="w-full py-3 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
  >
            {saving ? "Saving Address..." : "Save Address"}
          </button>
        </form>
      </div>
    </div>;
};
export {
  AddressesView
};
