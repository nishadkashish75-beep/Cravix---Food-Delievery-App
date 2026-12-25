import { Bike, Clock, LogOut, MapPin, Phone, ShoppingBag, Store, XCircle } from "lucide-react";

const PartnerApprovalGate = ({
  user,
  profile,
  accountRole,
  partnerApprovalStatus,
  onBrowseDiscover,
  onSignOut
}) => {
  const isRejected = partnerApprovalStatus === "rejected";
  const isRestaurant = accountRole === "restaurant";
  const roleTitle = isRestaurant ? "Restaurant Partner" : "Delivery Partner";
  const businessOrVehicle = isRestaurant
    ? profile?.partnerBusinessName || "Your Restaurant / Kitchen"
    : profile?.vehicleType || "Motorcycle / Scooter";

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
              isRejected
                ? "bg-brand/10 text-brand"
                : "bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400"
            }`}
          >
            {isRejected ? <XCircle className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className={isRejected ? "text-brand" : "text-amber-700 dark:text-amber-400"}>
                {isRejected ? "Application Rejected by Admin" : "Pending Cravix Admin Approval"}
              </span>
              <span className="text-neutral-400" aria-hidden="true">·</span>
              <span className="text-neutral-600 dark:text-neutral-400">{roleTitle}</span>
            </div>

            <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
              {isRejected
                ? "Your partner application was not approved"
                : "Your partner account is awaiting Admin verification"}
            </h1>

            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {isRejected
                ? "Only Cravix Admin can approve or reject partner registrations. Your partner dashboard access is currently disabled."
                : "Whenever a Restaurant Partner or Delivery Partner registers on Cravix, only the Platform Admin can approve or reject the request. Your dashboard will unlock automatically as soon as Admin approves your account."}
            </p>
          </div>
        </div>

        {isRejected && profile?.partnerApprovalNote && (
          <div className="p-4 rounded-xl bg-brand/8 dark:bg-brand/15 border border-brand/25 space-y-1">
            <div className="text-xs font-bold text-brand">Admin Review Note</div>
            <p className="text-sm text-[#1C1C1C] dark:text-neutral-100">
              {profile.partnerApprovalNote}
            </p>
          </div>
        )}

        <div className="p-4 sm:p-5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <div className="text-neutral-500 dark:text-neutral-400 font-medium">Applicant</div>
            <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
              {profile?.displayName || user?.displayName || "Partner Applicant"}
            </div>
            {(profile?.email || user?.email) && (
              <div className="text-neutral-600 dark:text-neutral-400 truncate">
                {profile?.email || user?.email}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-1.5">
              {isRestaurant ? <Store className="w-3.5 h-3.5 text-brand" /> : <Bike className="w-3.5 h-3.5 text-brand" />}
              {isRestaurant ? "Restaurant / Kitchen" : "Delivery Vehicle"}
            </div>
            <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
              {businessOrVehicle}
            </div>
            {isRestaurant && profile?.partnerCuisines && (
              <div className="text-neutral-600 dark:text-neutral-400 truncate">
                {profile.partnerCuisines}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-brand" />
              Service Location
            </div>
            <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
              {profile?.savedLocality || "Central"}, {profile?.savedCity || "Bengaluru"}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-brand" />
              Contact Phone
            </div>
            <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {profile?.phone || "Not provided"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <button
            type="button"
            onClick={onBrowseDiscover}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-brand" />
            Browse Food as Customer
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

export { PartnerApprovalGate };
