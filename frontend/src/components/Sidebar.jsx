import { useState } from "react";
import {
  Bike,
  ClipboardList,
  Compass,
  LogOut,
  MapPin,
  Menu,
  Moon,
  ShieldCheck,
  Store,
  Sun,
  User,
  X
} from "lucide-react";
import { NotificationsCenter } from "./NotificationsCenter";

const Sidebar = ({
  currentView,
  onNavigate,
  user,
  accountRole,
  isAdmin,
  isApprovedPartner = false,
  activeOrderCount = 0,
  notifications = [],
  onSelectNotificationOrder,
  theme,
  onToggleTheme,
  onSignIn,
  onSignOut
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = (() => {
    if (isAdmin || accountRole === "admin") {
      return [
        { id: "admin", label: "Admin Console", icon: ShieldCheck },
        { id: "discover", label: "Discover", icon: Compass },
        {
          id: "orders",
          label: "Live Orders",
          badge: activeOrderCount > 0 ? activeOrderCount : 0,
          icon: ClipboardList
        },
        { id: "profile", label: "Profile", icon: User }
      ];
    }
    if (accountRole === "restaurant") {
      if (!isApprovedPartner) {
        return [
          { id: "admin", label: "Approval Status", icon: ShieldCheck },
          { id: "discover", label: "Discover", icon: Compass },
          { id: "profile", label: "Profile", icon: User }
        ];
      }
      return [
        { id: "admin", label: "Kitchen Hub", icon: Store },
        { id: "discover", label: "Discover", icon: Compass },
        {
          id: "orders",
          label: "Live Orders",
          badge: activeOrderCount > 0 ? activeOrderCount : 0,
          icon: ClipboardList
        },
        { id: "profile", label: "Profile", icon: User }
      ];
    }
    if (accountRole === "delivery_partner") {
      return [
        {
          id: "delivery",
          label: isApprovedPartner ? "Delivery Desk" : "Approval Status",
          icon: Bike
        },
        { id: "discover", label: "Discover", icon: Compass },
        { id: "profile", label: "Profile", icon: User }
      ];
    }
    return [
      { id: "discover", label: "Discover", icon: Compass },
      {
        id: "orders",
        label: "Live Orders",
        badge: activeOrderCount > 0 ? activeOrderCount : 0,
        icon: ClipboardList
      },
      { id: "addresses", label: "Saved Places", icon: MapPin },
      { id: "profile", label: "Profile", icon: User }
    ];
  })();

  const defaultHomeView =
    isAdmin || accountRole === "admin" || accountRole === "restaurant"
      ? "admin"
      : accountRole === "delivery_partner"
        ? "delivery"
        : "discover";

  const handleNavClick = (view) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  const renderNavLinks = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = currentView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNavClick(item.id)}
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              isActive
                ? "bg-brand/10 text-brand font-semibold"
                : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/70 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums shrink-0 ${
                  isActive
                    ? "bg-brand text-white"
                    : "bg-neutral-200/80 dark:bg-neutral-800 text-[#1C1C1C] dark:text-neutral-200"
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderFooterControls = (notifPlacement) => (
    <div className="p-3 border-t border-neutral-200/80 dark:border-neutral-800 space-y-2.5 shrink-0">
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-pressed={theme === "dark"}
          className="flex-1 inline-flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === "dark" ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 shrink-0" />
              <span>Dark Mode</span>
            </>
          )}
        </button>

        {user && (
          <NotificationsCenter
            notifications={notifications}
            onSelectOrder={(orderId) => {
              onSelectNotificationOrder(orderId);
              setMobileOpen(false);
            }}
            placement={notifPlacement}
          />
        )}
      </div>

      {user ? (
        <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/70 dark:border-neutral-800 space-y-2">
          <div className="min-w-0 px-0.5">
            <div className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
              {user.displayName || "Account"}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
              {user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onSignOut();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onSignIn();
          }}
          className="w-full inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold text-white bg-brand hover:bg-brand-dark rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Login / Register
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden md:flex md:flex-col w-60 lg:w-64 shrink-0 sticky top-0 h-screen bg-white dark:bg-[#17191E] border-r border-neutral-200/80 dark:border-neutral-800 transition-colors z-30">
        <div className="px-5 h-16 flex items-center border-b border-neutral-200/80 dark:border-neutral-800 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick(defaultHomeView)}
            className="font-display text-2xl font-extrabold italic tracking-tight text-brand whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            cravix
          </button>
        </div>

        {renderNavLinks()}
        {renderFooterControls("left-sidebar")}
      </aside>

      {/* Mobile Compact Header Bar (for opening Sidebar Drawer) */}
      <div className="md:hidden sticky top-0 z-40 h-14 px-4 bg-white/95 dark:bg-[#17191E]/95 backdrop-blur-sm border-b border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation sidebar"
            className="p-2 -ml-2 rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleNavClick(defaultHomeView)}
            className="font-display text-xl font-extrabold italic tracking-tight text-brand whitespace-nowrap shrink-0 cursor-pointer"
          >
            cravix
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={theme === "dark"}
            className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 cursor-pointer"
          >
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          {user && (
            <NotificationsCenter
              notifications={notifications}
              onSelectOrder={onSelectNotificationOrder}
              placement="bottom-right"
            />
          )}
        </div>
      </div>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#17191E] border-r border-neutral-200 dark:border-neutral-800 flex flex-col shadow-2xl z-10">
            <div className="px-5 h-14 flex items-center justify-between border-b border-neutral-200/80 dark:border-neutral-800 shrink-0">
              <button
                type="button"
                onClick={() => handleNavClick(defaultHomeView)}
                className="font-display text-xl font-extrabold italic tracking-tight text-brand whitespace-nowrap shrink-0 cursor-pointer"
              >
                cravix
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation sidebar"
                className="p-2 -mr-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderNavLinks()}
            {renderFooterControls("left-sidebar")}
          </aside>
        </div>
      )}
    </>
  );
};

export { Sidebar };
