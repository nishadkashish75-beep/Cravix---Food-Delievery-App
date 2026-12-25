import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  UserPlus
} from "lucide-react";
import {
  assignRestaurantEmail,
  buildDefaultRestaurantEmail,
  bulkAssignMissingRestaurantEmails,
  bulkProvisionExistingRestaurants,
  isValidEmailAddress,
  logAccountActivity,
  provisionRestaurantAccount,
  togglePartnerAccountStatus,
  triggerPartnerPasswordReset
} from "../utils/passwordProvisioning";

function formatAuditTime(ts) {
  if (!ts) return "Just now";
  const ms =
    typeof ts?.toDate === "function"
      ? ts.toDate().getTime()
      : typeof ts?.seconds === "number"
        ? ts.seconds * 1000
        : 0;
  if (!ms) return "Just now";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(ms));
}

export const RestaurantMigrationTab = ({
  user,
  restaurants = [],
  partnerUsers = [],
  accountActivityLogs = []
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [emailDraftByRestId, setEmailDraftByRestId] = useState({});
  const [busyRestId, setBusyRestId] = useState(null);
  const [emailBulkBusy, setEmailBulkBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [failedItems, setFailedItems] = useState([]);
  const [revealedCredentials, setRevealedCredentials] = useState([]);
  const [copiedId, setCopiedId] = useState("");
  const [instructionsPreview, setInstructionsPreview] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [customInitialPassword, setCustomInitialPassword] = useState("");
  const [showCustomPassword, setShowCustomPassword] = useState(false);
  const [requireFirstLoginChange, setRequireFirstLoginChange] = useState(true);
  const stopBulkRef = useRef(false);

  const userByUid = useMemo(() => {
    const map = new Map();
    for (const u of partnerUsers) {
      map.set(u.uid, u);
    }
    return map;
  }, [partnerUsers]);

  const enrichedRestaurants = useMemo(() => {
    return restaurants.map((r) => {
      const linkedUid = r.accountUid || (r.ownerId && r.ownerId !== "platform_catalog" ? r.ownerId : "");
      const linkedUser = linkedUid ? userByUid.get(linkedUid) : null;
      const email = (r.accountEmail || r.email || linkedUser?.email || "").trim().toLowerCase();
      const hasValidEmail = isValidEmailAddress(email);
      const isSuspended =
        r.accountStatus === "suspended" || linkedUser?.accountStatus === "suspended";
      const hasAccount = Boolean(linkedUid);
      const migrationState = !hasAccount
        ? hasValidEmail
          ? "ready"
          : "missing_email"
        : isSuspended
          ? "suspended"
          : "provisioned";

      return {
        ...r,
        linkedUid,
        linkedUser,
        resolvedEmail: email,
        hasValidEmail,
        isSuspended,
        hasAccount,
        migrationState,
        mustChangePassword: Boolean(linkedUser?.mustChangePassword)
      };
    });
  }, [restaurants, userByUid]);

  const counts = useMemo(() => {
    let provisioned = 0;
    let ready = 0;
    let missingEmail = 0;
    let suspended = 0;
    for (const r of enrichedRestaurants) {
      if (r.migrationState === "provisioned") provisioned++;
      else if (r.migrationState === "ready") ready++;
      else if (r.migrationState === "missing_email") missingEmail++;
      else if (r.migrationState === "suspended") suspended++;
    }
    return {
      total: enrichedRestaurants.length,
      provisioned,
      ready,
      missingEmail,
      suspended
    };
  }, [enrichedRestaurants]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRestaurants.filter((r) => {
      if (statusFilter !== "all" && r.migrationState !== statusFilter) return false;
      if (q) {
        const hay = `${r.name} ${r.city} ${r.locality} ${r.resolvedEmail} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedRestaurants, searchQuery, statusFilter]);

  const handleAssignEmail = async (rest) => {
    const draft = (emailDraftByRestId[rest.id] ?? buildDefaultRestaurantEmail(rest)).trim().toLowerCase();
    setBusyRestId(rest.id);
    setFeedback(null);
    try {
      const saved = await assignRestaurantEmail({
        adminUser: user,
        restaurant: rest,
        email: draft
      });
      setFeedback({ type: "success", text: `Saved business email (${saved}) for ${rest.name}.` });
      setEmailDraftByRestId((prev) => {
        const next = { ...prev };
        delete next[rest.id];
        return next;
      });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to save email." });
    } finally {
      setBusyRestId(null);
    }
  };

  const handleCreateSingle = async (rest) => {
    const cleanPwd = customInitialPassword.trim();
    if (cleanPwd && cleanPwd.length < 6) {
      setFeedback({ type: "error", text: "Custom initial password must be at least 6 characters." });
      return;
    }
    setBusyRestId(rest.id);
    setFeedback(null);
    try {
      const fallbackAuto = rest.hasValidEmail ? rest.resolvedEmail : buildDefaultRestaurantEmail(rest);
      const inlineEmail = (emailDraftByRestId[rest.id] ?? fallbackAuto).trim().toLowerCase();
      const cred = await provisionRestaurantAccount({
        adminUser: user,
        restaurant: rest,
        emailOverride: inlineEmail,
        tempPasswordOverride: cleanPwd,
        requirePasswordChange: cleanPwd ? requireFirstLoginChange : true
      });
      setRevealedCredentials([cred]);
      setFeedback({
        type: "success",
        text: `Created isolated account for ${rest.name}. Copy the credentials below.`
      });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to provision account." });
    } finally {
      setBusyRestId(null);
    }
  };

  const handleAutoFillMissingEmails = async () => {
    if (counts.missingEmail === 0) {
      setFeedback({ type: "success", text: "All restaurants already have valid business emails." });
      return;
    }
    setEmailBulkBusy(true);
    setFeedback(null);
    try {
      const { assigned } = await bulkAssignMissingRestaurantEmails({
        adminUser: user,
        restaurants: enrichedRestaurants
      });
      setFeedback({
        type: "success",
        text: `Assigned unique @cravix.in emails to ${assigned.length} restaurant${assigned.length === 1 ? "" : "s"}. Now click "Create All Restaurant Accounts" to generate their passwords.`
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to auto-assign restaurant emails."
      });
    } finally {
      setEmailBulkBusy(false);
    }
  };

  const handleBulkProvision = async () => {
    const needsAutoEmails = counts.missingEmail > 0;
    if (counts.ready === 0 && !needsAutoEmails) {
      setFeedback({
        type: "error",
        text: "All restaurants already have provisioned login accounts."
      });
      return;
    }
    stopBulkRef.current = false;
    setBulkBusy(true);
    setFeedback(null);
    setFailedItems([]);
    setRevealedCredentials([]);
    try {
      let targetRestaurants = enrichedRestaurants;
      let autoAssignedCount = 0;
      if (needsAutoEmails) {
        setBulkProgress({ current: 0, total: counts.missingEmail, name: "Assigning missing emails..." });
        const { assigned } = await bulkAssignMissingRestaurantEmails({
          adminUser: user,
          restaurants: enrichedRestaurants
        });
        autoAssignedCount = assigned.length;
        const assignedMap = new Map(assigned.map((a) => [a.restaurantId, a.email]));
        targetRestaurants = enrichedRestaurants.map((r) => {
          const email = assignedMap.get(r.id);
          return email ? { ...r, email, accountEmail: email, resolvedEmail: email, hasValidEmail: true } : r;
        });
      }

      const eligibleTotal = targetRestaurants.filter((r) => {
        const hasAccount = Boolean(r.accountUid) || Boolean(r.ownerId && r.ownerId !== "platform_catalog");
        const email = r.resolvedEmail || r.accountEmail || r.email || "";
        return !hasAccount && isValidEmailAddress(email);
      }).length;

      const cleanPwd = customInitialPassword.trim();
      if (cleanPwd && cleanPwd.length < 6) {
        setFeedback({ type: "error", text: "Custom initial password must be at least 6 characters." });
        return;
      }
      setBulkProgress({
        current: 0,
        total: eligibleTotal,
        name: "Starting...",
        createdCount: 0,
        failedCount: 0
      });
      const { created, failed, remaining, haltedReason } = await bulkProvisionExistingRestaurants({
        adminUser: user,
        restaurants: targetRestaurants,
        processAll: true,
        customInitialPassword: cleanPwd,
        requirePasswordChange: cleanPwd ? requireFirstLoginChange : true,
        onProgress: (p) => setBulkProgress(p),
        onItemCreated: (cred) => setRevealedCredentials((prev) => [...prev, cred]),
        shouldStop: () => stopBulkRef.current
      });
      setFailedItems(failed);
      const parts = [];
      if (autoAssignedCount > 0) parts.push(`${autoAssignedCount} emails assigned`);
      parts.push(`${created.length} accounts created`);
      if (remaining > 0) parts.push(`${remaining} remaining`);
      if (failed.length > 0) parts.push(`${failed.length} failed (${failed[0].error})`);
      if (haltedReason) parts.push(haltedReason);

      setFeedback({
        type: failed.length > 0 && created.length === 0 ? "error" : "success",
        text: `Migration update: ${parts.join(" · ")}.`
      });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Bulk provisioning failed." });
    } finally {
      setBulkBusy(false);
      setBulkProgress(null);
      stopBulkRef.current = false;
    }
  };

  const handleResetPassword = async (rest) => {
    if (!rest.resolvedEmail) {
      setFeedback({ type: "error", text: `${rest.name} has no email assigned.` });
      return;
    }
    setBusyRestId(rest.id);
    setFeedback(null);
    try {
      await triggerPartnerPasswordReset({
        adminUser: user,
        email: rest.resolvedEmail,
        targetUid: rest.linkedUid,
        restaurantId: rest.id,
        restaurantName: rest.name
      });
      setFeedback({
        type: "success",
        text: `Password reset email sent to ${rest.resolvedEmail} and first-login password reset flag enabled.`
      });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to send reset email." });
    } finally {
      setBusyRestId(null);
    }
  };

  const handleResendInstructions = async (rest) => {
    const loginUrl = `${window.location.origin}/restaurant/login`;
    const body = `Cravix Partner Portal Access — ${rest.name}\nLogin URL: ${loginUrl}\nEmail: ${rest.resolvedEmail || "(assign email first)"}\nSecurity: Sign in using your temporary password (or click Forgot Password on the login page to set a new password immediately). Password update is enforced on first login.`;
    setInstructionsPreview({
      restaurantName: rest.name,
      email: rest.resolvedEmail,
      loginUrl,
      body
    });
    try {
      await logAccountActivity({
        actionType: "activation_instructions_prepared",
        restaurantId: rest.id,
        restaurantName: rest.name,
        targetUid: rest.linkedUid,
        targetEmail: rest.resolvedEmail,
        actorUid: user.uid,
        note: `Activation instructions generated for ${rest.resolvedEmail || rest.name}`
      });
    } catch {
    }
  };

  const handleToggleSuspend = async (rest) => {
    setBusyRestId(rest.id);
    setFeedback(null);
    try {
      const next = await togglePartnerAccountStatus({
        adminUser: user,
        targetUid: rest.linkedUid,
        targetEmail: rest.resolvedEmail,
        restaurantId: rest.id,
        restaurantName: rest.name,
        suspend: !rest.isSuspended
      });
      setFeedback({
        type: "success",
        text: `${rest.name} account is now ${next}.`
      });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to update account status." });
    } finally {
      setBusyRestId(null);
    }
  };

  const copyText = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((c) => (c === key ? "" : c)), 1800);
    } catch {
    }
  };

  const copyAllCredentials = () => {
    if (revealedCredentials.length === 0) return;
    const loginUrl = `${window.location.origin}/restaurant/login`;
    const allText = revealedCredentials
      .map(
        (c, idx) =>
          `${idx + 1}. ${c.restaurantName}\nLogin URL: ${loginUrl}\nEmail: ${c.email}\nTemporary Password: ${c.tempPassword}`
      )
      .join("\n\n");
    void copyText("all_creds", allText);
  };

  const downloadCredentialsCsv = () => {
    if (revealedCredentials.length === 0) return;
    const loginUrl = `${window.location.origin}/restaurant/login`;
    const esc = (v) => {
      let s = v === null || v === undefined ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ["Restaurant Name", "Restaurant ID", "Login Email", "Temporary Password", "Portal URL"].map(esc).join(","),
      ...revealedCredentials.map((c) =>
        [c.restaurantName, c.restaurantId || "", c.email, c.tempPassword, loginUrl].map(esc).join(",")
      )
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cravix_restaurant_credentials_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Total Restaurants</div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Provisioned Accounts</div>
          <div className="text-2xl font-bold text-[#24963F] mt-1 tabular-nums">
            {counts.provisioned}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Eligible to Create</div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
            {counts.ready}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Missing Email</div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
            {counts.missingEmail}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Suspended</div>
          <div className="text-2xl font-bold text-brand mt-1 tabular-nums">
            {counts.suspended}
          </div>
        </div>
      </div>

      {/* Bulk Migration Action Bar */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Existing Restaurant Account Migration
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-2xl">
              Auto-assigns unique business emails and creates isolated Firebase Auth accounts for all restaurants in one run without overwriting active owners or storing plaintext passwords. Temporary passwords use server CSPRNG and can be exported as CSV.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {counts.missingEmail > 0 && !bulkBusy && (
              <button
                type="button"
                disabled={emailBulkBusy || bulkBusy}
                onClick={handleAutoFillMissingEmails}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50 text-[#1C1C1C] dark:text-neutral-100 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                {emailBulkBusy
                  ? "Assigning Emails..."
                  : `Auto-Fill Missing Emails (${counts.missingEmail})`}
              </button>
            )}

            {bulkBusy && (
              <button
                type="button"
                onClick={() => {
                  stopBulkRef.current = true;
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-brand/40 bg-brand/10 hover:bg-brand/20 text-brand text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop After Current
              </button>
            )}

            <button
              type="button"
              disabled={bulkBusy || emailBulkBusy || (counts.ready === 0 && counts.missingEmail === 0)}
              onClick={handleBulkProvision}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {bulkBusy && bulkProgress
                ? bulkProgress.total > 0
                  ? `Creating ${bulkProgress.current}/${bulkProgress.total}`
                  : bulkProgress.name
                : `Create All Restaurant Accounts (${counts.ready + counts.missingEmail})`}
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
          <div className="flex-1 max-w-sm">
            <label
              htmlFor="migration-custom-password"
              className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1"
            >
              Optional Shared Initial Password (leave blank for auto-generated passwords)
            </label>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="migration-custom-password"
                type={showCustomPassword ? "text" : "password"}
                value={customInitialPassword}
                onChange={(e) => setCustomInitialPassword(e.target.value)}
                placeholder="Min 6 chars (optional)"
                autoComplete="new-password"
                className="w-full pl-9 pr-9 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs text-[#1C1C1C] dark:text-neutral-100"
              />
              <button
                type="button"
                onClick={() => setShowCustomPassword((s) => !s)}
                aria-label={showCustomPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                {showCustomPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          {customInitialPassword.trim().length > 0 && (
            <label className="inline-flex items-center gap-2 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 sm:mt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={requireFirstLoginChange}
                onChange={(e) => setRequireFirstLoginChange(e.target.checked)}
                className="rounded border-neutral-300 text-brand focus:ring-brand"
              />
              Require password change on first login
            </label>
          )}
        </div>

        {bulkBusy && bulkProgress && bulkProgress.total > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-300">
              <span className="truncate font-medium">
                Provisioning: <strong className="text-[#1C1C1C] dark:text-neutral-100">{bulkProgress.name}</strong>
              </span>
              <span className="tabular-nums font-bold shrink-0">
                {bulkProgress.current} / {bulkProgress.total} ({Math.round((bulkProgress.current / bulkProgress.total) * 100)}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div
                className="h-full bg-brand transition-all duration-200"
                style={{ width: `${Math.min(100, Math.round((bulkProgress.current / bulkProgress.total) * 100))}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-brand/10 border-brand/30 text-brand"
              : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-[#24963F]"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {failedItems.length > 0 && (
        <div className="p-4 rounded-2xl bg-brand/5 border border-brand/25 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-brand flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              Failed Account Creations ({failedItems.length})
            </span>
            <button
              type="button"
              onClick={() => setFailedItems([])}
              className="text-brand font-semibold underline cursor-pointer"
            >
              Hide
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
            {failedItems.slice(0, 15).map((item, idx) => (
              <div
                key={`${item.restaurantId}_${idx}`}
                className="p-2.5 rounded-xl bg-white dark:bg-[#17191E] border border-brand/20 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
              >
                <div>
                  <span className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                    {item.restaurantName}
                  </span>
                  {item.email && (
                    <span className="font-mono text-neutral-500 dark:text-neutral-400">
                      {" "}({item.email})
                    </span>
                  )}
                </div>
                <span className="text-brand font-medium">{item.error}</span>
              </div>
            ))}
            {failedItems.length > 15 && (
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Showing first 15 of {failedItems.length} failures.
              </div>
            )}
          </div>
        </div>
      )}

      {/* One-time Temporary Credentials Reveal Panel */}
      {revealedCredentials.length > 0 && (
        <div className="p-5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                One-Time Temporary Credentials ({revealedCredentials.length})
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Save, copy, or download these credentials now. Cravix does not store plaintext passwords anywhere — once dismissed, use Password Reset if lost.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyAllCredentials}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#17191E] border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap cursor-pointer"
              >
                {copiedId === "all_creds" ? <Check className="w-3.5 h-3.5 text-[#24963F]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === "all_creds" ? "Copied All" : "Copy All"}
              </button>
              <button
                type="button"
                onClick={downloadCredentialsCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => setRevealedCredentials([])}
                className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#17191E] border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap cursor-pointer"
              >
                Done &amp; Clear Screen
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {revealedCredentials.map((cred) => {
              const copyPayload = `Portal: ${window.location.origin}/restaurant/login\nRestaurant: ${cred.restaurantName}\nEmail: ${cred.email}\nTemporary Password: ${cred.tempPassword}`;
              return (
                <div
                  key={cred.uid}
                  className="p-3.5 rounded-xl bg-white dark:bg-[#17191E] border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {cred.restaurantName}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-400">
                      Login Email: <span className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-200">{cred.email}</span>
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-400">
                      Temporary Password:{" "}
                      <span className="font-mono font-bold text-brand select-all">
                        {cred.tempPassword}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyText(cred.uid, copyPayload)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer shrink-0"
                  >
                    {copiedId === cred.uid ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#24963F]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Credentials
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Activation Instructions Drawer/Preview */}
      {instructionsPreview && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
              Activation Instructions — {instructionsPreview.restaurantName}
            </h3>
            <button
              type="button"
              onClick={() => setInstructionsPreview(null)}
              className="text-xs font-semibold text-neutral-500 hover:underline cursor-pointer"
            >
              Close
            </button>
          </div>
          <pre className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] text-xs font-mono text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">
            {instructionsPreview.body}
          </pre>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => copyText("instr", instructionsPreview.body)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-bold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedId === "instr" ? "Copied Instructions" : "Copy Activation Message"}
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search restaurant, city, locality, or email..."
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs text-[#1C1C1C] dark:text-neutral-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-800">
          {[
            { id: "all", label: `All (${counts.total})` },
            { id: "missing_email", label: `Missing Email (${counts.missingEmail})` },
            { id: "ready", label: `Eligible (${counts.ready})` },
            { id: "provisioned", label: `Active (${counts.provisioned})` },
            { id: "suspended", label: `Suspended (${counts.suspended})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Restaurants Migration Table */}
      <div className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229]/60 text-neutral-500 dark:text-neutral-400 font-semibold">
                <th className="py-3 px-4">Restaurant</th>
                <th className="py-3 px-4">Account Email &amp; Verification</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4 text-right">Migration &amp; Security Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-neutral-500 dark:text-neutral-400">
                    No restaurants match this filter.
                  </td>
                </tr>
              ) : (
                filteredRows.slice(0, visibleLimit).map((rest) => {
                  const isBusy = busyRestId === rest.id;
                  const suggestedEmail = buildDefaultRestaurantEmail(rest);
                  const draftEmail = emailDraftByRestId[rest.id] ?? suggestedEmail;
                  return (
                    <tr key={rest.id} className="hover:bg-neutral-50/60 dark:hover:bg-[#1F2229]/40">
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-bold text-sm text-[#1C1C1C] dark:text-neutral-100">
                          {rest.name}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {rest.locality}, {rest.city}
                        </div>
                        <div className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                          ID: {rest.id}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top min-w-[260px]">
                        {rest.hasValidEmail ? (
                          <div className="space-y-1">
                            <div className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-200 flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-[#24963F]" />
                              {rest.resolvedEmail}
                            </div>
                            {rest.linkedUid && (
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                                UID: {rest.linkedUid.slice(0, 14)}...
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <input
                              type="email"
                              value={draftEmail}
                              onChange={(e) =>
                                setEmailDraftByRestId((prev) => ({
                                  ...prev,
                                  [rest.id]: e.target.value
                                }))
                              }
                              placeholder={suggestedEmail}
                              className="flex-1 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-mono text-[#1C1C1C] dark:text-neutral-100"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !isValidEmailAddress(draftEmail)}
                              onClick={() => handleAssignEmail(rest)}
                              className="px-3 py-1.5 rounded-lg bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-40 text-white dark:text-[#111318] text-[11px] font-bold whitespace-nowrap cursor-pointer"
                            >
                              Save Email
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {rest.migrationState === "provisioned" && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 font-bold text-[#24963F]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Account Active
                            </span>
                            {rest.mustChangePassword && (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400">
                                Must change password on login
                              </div>
                            )}
                          </div>
                        )}
                        {rest.migrationState === "ready" && (
                          <span className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400">
                            <UserPlus className="w-3.5 h-3.5" />
                            Eligible · No Account
                          </span>
                        )}
                        {rest.migrationState === "missing_email" && (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Missing Email
                          </span>
                        )}
                        {rest.migrationState === "suspended" && (
                          <span className="inline-flex items-center gap-1 font-bold text-brand">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Suspended
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {!rest.hasAccount ? (
                            <button
                              type="button"
                              disabled={isBusy || (!rest.hasValidEmail && !isValidEmailAddress(draftEmail))}
                              onClick={() => handleCreateSingle(rest)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-dark disabled:opacity-45 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              {isBusy ? "Creating..." : "Create Account"}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResetPassword(rest)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-semibold text-[#1C1C1C] dark:text-neutral-200 whitespace-nowrap cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Reset Password
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResendInstructions(rest)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-semibold text-[#1C1C1C] dark:text-neutral-200 whitespace-nowrap cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                Activation Info
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleSuspend(rest)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                                  rest.isSuspended
                                    ? "bg-[#24963F]/10 text-[#24963F] hover:bg-[#24963F] hover:text-white"
                                    : "bg-brand/10 text-brand hover:bg-brand hover:text-white"
                                }`}
                              >
                                {rest.isSuspended ? (
                                  <>
                                    <PlayCircle className="w-3 h-3" />
                                    Activate
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="w-3 h-3" />
                                    Suspend
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {filteredRows.length > visibleLimit && (
          <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/60 dark:bg-[#1F2229]/40 text-xs">
            <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
              Showing {Math.min(visibleLimit, filteredRows.length)} of {filteredRows.length} restaurants
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] font-semibold text-[#1C1C1C] dark:text-neutral-200 cursor-pointer"
              >
                Show +60 More
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filteredRows.length)}
                className="px-3 py-1.5 rounded-lg bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] font-bold cursor-pointer"
              >
                Show All ({filteredRows.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Security & Provisioning Audit Log */}
      <section className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
          Account Creation &amp; Security Audit Logs ({accountActivityLogs.length})
        </h3>
        {accountActivityLogs.length === 0 ? (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Account provisioning, password reset, and suspension actions appear here automatically.
          </p>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 max-h-64 overflow-y-auto text-xs">
            {accountActivityLogs.slice(0, 30).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                    {log.actionType.replace(/_/g, " ")}
                  </span>
                  {log.restaurantName && (
                    <span className="text-neutral-600 dark:text-neutral-300">
                      {" "}· {log.restaurantName}
                    </span>
                  )}
                  {log.targetEmail && (
                    <span className="font-mono text-neutral-500 dark:text-neutral-400">
                      {" "}({log.targetEmail})
                    </span>
                  )}
                  {log.note && (
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {log.note}
                    </div>
                  )}
                </div>
                <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                  {formatAuditTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
