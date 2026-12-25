import { useState } from "react";
import {
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "../utils/mongoDbClient";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldAlert,
  Store
} from "lucide-react";
import {
  auth,
  browserLocalPersistence,
  browserSessionPersistence,
  db,
  sendPasswordResetEmail,
  setPersistence,
  updatePassword
} from "../firebase";
import { logAccountActivity } from "../utils/passwordProvisioning";

export const RestaurantLoginPage = ({
  user,
  userProfile,
  accountRole,
  isAdmin,
  partnerApprovalStatus,
  authSuspendedMessage = "",
  onClearSuspensionMessage,
  onNavigateHome,
  onSuccessRedirectDashboard
}) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [mode, setMode] = useState("login"); // login | forgot
  const [resetEmail, setResetEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [infoMsg, setInfoMsg] = useState(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const mustChangePassword = Boolean(user && userProfile?.mustChangePassword === true && !isAdmin);
  const isSuspended = Boolean(user && userProfile?.accountStatus === "suspended");

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (onClearSuspensionMessage) onClearSuspensionMessage();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg("Enter both your restaurant email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      const code = typeof err?.code === "string" ? err.code : "";
      if (
        code.includes("invalid-credential") ||
        code.includes("wrong-password") ||
        code.includes("user-not-found")
      ) {
        setErrorMsg("Invalid email or password. Use Forgot Password or contact Cravix Super Admin.");
      } else if (code.includes("user-disabled")) {
        setErrorMsg("This restaurant account has been disabled.");
      } else if (code.includes("too-many-requests")) {
        setErrorMsg("Too many failed attempts. Please wait a few minutes before trying again.");
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Unable to sign in.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const cleanReset = resetEmail.trim().toLowerCase();
    if (!cleanReset) {
      setErrorMsg("Enter your registered restaurant email address.");
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, cleanReset);
      setInfoMsg(`Password reset instructions sent to ${cleanReset}. Check your inbox and spam folder.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send password reset email.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirstLoginPasswordUpdate = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setErrorMsg("Include at least one uppercase letter, one lowercase letter, and one number.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirmation do not match.");
      return;
    }
    if (!auth.currentUser) {
      setErrorMsg("Session expired. Please sign in again.");
      return;
    }
    setChangingPassword(true);
    try {
      await updatePassword(auth.currentUser, newPassword);
      await updateDoc(doc(db, "users", auth.currentUser.uid), {
        mustChangePassword: false,
        passwordUpdatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      await logAccountActivity({
        actionType: "first_login_password_changed",
        restaurantId: userProfile?.linkedRestaurantId || userProfile?.claimedRestaurantId || "",
        restaurantName: userProfile?.partnerBusinessName || userProfile?.displayName || "",
        targetUid: auth.currentUser.uid,
        targetEmail: auth.currentUser.email || "",
        actorUid: auth.currentUser.uid,
        note: "Restaurant partner set permanent password on first login"
      });
      setInfoMsg("Password updated successfully. Redirecting to your kitchen dashboard...");
      if (onSuccessRedirectDashboard) {
        onSuccessRedirectDashboard();
      }
    } catch (err) {
      const code = typeof err?.code === "string" ? err.code : "";
      if (code.includes("requires-recent-login")) {
        setErrorMsg("Please sign out and sign back in with your temporary password, then set your new password.");
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to update password.");
      }
    } finally {
      setChangingPassword(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationSent(true);
    } catch {
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0D0F14] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Cravix Home
          </button>
          <span className="font-display text-lg font-extrabold tracking-tight text-brand">
            cravix
          </span>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229]/60 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                Restaurant Partner Portal
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Sign in with your individual restaurant credentials
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {authSuspendedMessage && (
              <div className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authSuspendedMessage}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#24963F] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* Authenticated state handling */}
            {user && !isSuspended ? (
              mustChangePassword ? (
                <form onSubmit={handleFirstLoginPasswordUpdate} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4" />
                      First-Login Password Change Required
                    </div>
                    <p>
                      For kitchen security, replace your temporary password before opening your restaurant dashboard.
                    </p>
                  </div>

                  {!user.emailVerified && (
                    <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs flex items-center justify-between gap-2">
                      <span className="text-neutral-600 dark:text-neutral-300">
                        {verificationSent ? "Verification link sent." : "Email not verified yet."}
                      </span>
                      {!verificationSent && (
                        <button
                          type="button"
                          onClick={handleResendVerification}
                          className="font-semibold text-brand hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Send verification
                        </button>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      New Permanent Password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 chars, upper + lower + digit"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((s) => !s)}
                        aria-label={showNewPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                    >
                      Sign Out
                    </button>
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="flex-1 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {changingPassword ? "Updating Password..." : "Save Password & Open Dashboard"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-700 space-y-1">
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">Signed in as</div>
                    <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {userProfile?.partnerBusinessName || user.displayName || user.email}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {user.email} · Role: {isAdmin ? "Super Admin" : accountRole.replace("_", " ")}
                    </div>
                  </div>

                  {!user.emailVerified && accountRole === "restaurant" && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                      <span>{verificationSent ? "Verification link sent to your email." : "Please verify your email address."}</span>
                      {!verificationSent && (
                        <button
                          type="button"
                          onClick={handleResendVerification}
                          className="font-bold underline cursor-pointer shrink-0"
                        >
                          Verify Now
                        </button>
                      )}
                    </div>
                  )}

                  {accountRole === "restaurant" && partnerApprovalStatus !== "approved" && !isAdmin && (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                      Your partner status is currently <span className="font-bold">{partnerApprovalStatus}</span>. Only approved restaurant partners can manage live orders.
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    {(isAdmin || accountRole === "restaurant" || accountRole === "delivery_partner") && (
                      <button
                        type="button"
                        onClick={onSuccessRedirectDashboard}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
                      >
                        {isAdmin
                          ? "Open Super Admin Console"
                          : accountRole === "delivery_partner"
                            ? "Open Delivery Dashboard"
                            : "Open Restaurant Dashboard"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
                    >
                      Switch Account
                    </button>
                  </div>
                </div>
              )
            ) : mode === "forgot" ? (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Registered Restaurant Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="kitchen@yourrestaurant.in"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:underline cursor-pointer"
                  >
                    Back to Login
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-60 text-white dark:text-[#111318] text-xs font-bold cursor-pointer"
                  >
                    {submitting ? "Sending..." : "Send Reset Link"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="rest-login-email"
                    className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1"
                  >
                    Restaurant Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="rest-login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@restaurant.in"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rest-login-password"
                    className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="rest-login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-neutral-300 text-brand focus:ring-brand"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setMode("forgot");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="font-semibold text-brand hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  {submitting ? "Signing in..." : "Sign In to Kitchen Dashboard"}
                </button>
              </form>
            )}
          </div>
        </div>

        <p className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
          Each restaurant uses isolated credentials provisioned by Cravix Super Admin. Need access? Ask your platform admin to run Restaurant Account Migration.
        </p>
      </div>
    </div>
  );
};
