import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { AppShell } from "../components/AppShell";
import {
  AccountDetailsIcon,
  PrivacyPolicyIcon,
  SettingsIcon,
} from "../components/icons/FitCheckIcons";
import { normalizeEmailInput, normalizePhoneInput } from "../lib/authValidation";
import {
  normalizeUsernameInput,
  validateDateOfBirthInput,
  validateUsernameInput,
} from "../lib/profileValidation";
import {
  clearSavedLoginHint,
  readSavedLoginHint,
  storeBrowserPasswordCredential,
  writeSavedLoginHint,
  type SavedLoginHint,
} from "../lib/savedCredentials";
import { v1Api, subscribeSessionChange, type SessionResponse } from "../lib/v1Api";

export default function SettingsPage() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile / account fields
  const [username, setUsername] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [accountErr, setAccountErr] = useState<string | null>(null);

  // Change or set password fields
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  // Device saved login hint
  const [savedHint, setSavedHint] = useState<SavedLoginHint | null>(() =>
    typeof window !== "undefined" ? readSavedLoginHint() : null
  );

  const syncFromSession = (sess: SessionResponse) => {
    setSession(sess);
    setUsername(sess.user.username ?? "");
    setDateOfBirth(sess.user.date_of_birth ?? "");
    setFullName(sess.user.is_guest ? "" : (sess.user.display_name ?? ""));
    setPhone(sess.user.phone ?? "");
    setEmail(sess.user.email ?? "");
  };

  useEffect(() => {
    let active = true;
    v1Api
      .getSession()
      .then((sess) => {
        if (!active) return;
        syncFromSession(sess);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Could not load account settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsub = subscribeSessionChange((sess) => {
      if (active) syncFromSession(sess);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const authenticated = Boolean(session?.authenticated);
  const hasPassword = session?.user.has_password !== false;
  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    setAccountErr(null);

    const trimmedUname = username.trim();
    if (trimmedUname) {
      const uErr = validateUsernameInput(trimmedUname);
      if (uErr) {
        setAccountErr(uErr);
        return;
      }
    }
    const trimmedDob = dateOfBirth.trim();
    if (trimmedDob) {
      const dErr = validateDateOfBirthInput(trimmedDob);
      if (dErr) {
        setAccountErr(dErr);
        return;
      }
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !normalizeEmailInput(trimmedEmail)) {
      setAccountErr("Enter a valid email address.");
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !normalizePhoneInput(trimmedPhone)) {
      setAccountErr("Enter a valid phone number (7–15 digits, optional + country code).");
      return;
    }
    if (!fullName.trim()) {
      setAccountErr("Display name cannot be empty.");
      return;
    }

    setAccountSaving(true);
    try {
      const updated = await v1Api.updateAccount({
        full_name: fullName.trim(),
        username: trimmedUname ? normalizeUsernameInput(trimmedUname) : null,
        date_of_birth: trimmedDob || null,
        email: trimmedEmail || null,
        phone: trimmedPhone || null,
      });
      syncFromSession(updated);
      setAccountMsg("Account details updated.");
    } catch (err) {
      setAccountErr(err instanceof Error ? err.message : "Could not update account details.");
    } finally {
      setAccountSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);

    if (hasPassword && !currentPassword) {
      setPwErr("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPwErr("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwErr("New passwords do not match.");
      return;
    }

    setPwSaving(true);
    try {
      const updated = await v1Api.changePassword(hasPassword ? currentPassword : null, newPassword);
      syncFromSession(updated);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      const credId = updated.user.phone || updated.user.email || updated.user.username;
      if (credId && savedHint) {
        const stored = await storeBrowserPasswordCredential({
          identifier: credId,
          password: newPassword,
          name: updated.user.display_name,
        });
        const nextHint = writeSavedLoginHint({
          identifier: credId,
          method: updated.user.phone ? "phone" : "email",
          displayName: updated.user.display_name,
          hasBrowserCredential: stored,
        });
        setSavedHint(nextHint);
      }
      setPwMsg(
        hasPassword
          ? "Password changed cleanly across active sessions."
          : "Local password set. You can now sign in with your password too."
      );
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setPwSaving(false);
    }
  };

  const handleClearSavedHint = () => {
    clearSavedLoginHint();
    setSavedHint(null);
  };

  return (
    <AppShell title="Settings">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-wider text-[var(--forest)] uppercase">
                <SettingsIcon size={16} active />
                <span>Account Settings</span>
              </p>
              <h1 className="font-display mt-1 text-[34px] font-bold">
                Profile, Password &amp; Privacy
              </h1>
              <p className="mt-1 text-[15px] text-[var(--muted)]">
                Manage your username, date of birth, password, and saved login settings.
              </p>
            </div>
            <Link
              to="/privacy-policy"
              className="liquid-btn liquid-btn-glass inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-4 text-[14px] font-semibold"
            >
              <PrivacyPolicyIcon size={16} />
              <span>Privacy Policy</span>
            </Link>
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-[14px] border border-[var(--danger-text)]/30 bg-[var(--danger-bg)] px-4 py-3 text-[14px] font-semibold text-[var(--danger-text)]"
          >
            {loadError}
          </div>
        )}

        {!loading && !authenticated && (
          <section className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8">
            <h2 className="font-display text-[24px] font-bold">Sign in to edit account settings</h2>
            <p className="mt-1.5 text-[14.5px] text-[var(--muted)]">
              Create an account or sign in with your phone number, email, or Google to manage your
              username, date of birth, and password.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                to="/signin?next=%2Fsettings"
                className="inline-flex h-[48px] items-center rounded-[14px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)]"
              >
                Sign in or create account
              </Link>
              <Link
                to="/app"
                className="inline-flex h-[48px] items-center rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-5 text-[14px] font-semibold text-[var(--ink)]"
              >
                Back to workspace
              </Link>
            </div>
          </section>
        )}

        {authenticated && (
          <>
            {/* Profile Details: Username, DOB, Name, Phone, Email */}
            <section
              id="account-details"
              aria-labelledby="settings-profile-heading"
              className="scroll-mt-24 rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {session?.user.picture_url && (
                  <img
                    src={session.user.picture_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="mb-3 h-14 w-14 rounded-full object-cover"
                  />
                )}
                <h2
                  id="settings-profile-heading"
                  className="font-display inline-flex items-center gap-2 text-[24px] font-bold"
                >
                  <AccountDetailsIcon size={22} active />
                  <span>Identity &amp; Birthdate</span>
                </h2>
                <span className="rounded-full bg-[var(--mist)] px-3 py-1 text-[12px] font-semibold text-[var(--forest)]">
                  {session?.user.auth_provider === "google"
                    ? "Connected with Google"
                    : "Phone / Email Account"}
                </span>
              </div>

              {accountErr && (
                <p
                  role="alert"
                  className="mt-3 rounded-[10px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
                >
                  {accountErr}
                </p>
              )}
              {accountMsg && (
                <p
                  role="status"
                  className="mt-3 rounded-[10px] bg-[var(--mist)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--forest)]"
                >
                  {accountMsg}
                </p>
              )}

              <form onSubmit={handleSaveAccount} noValidate className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-username"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Username
                    </label>
                    <input
                      id="settings-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="your_username"
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-dob"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Date of birth (DOB)
                    </label>
                    <input
                      id="settings-dob"
                      type="date"
                      min="1900-01-01"
                      max={todayIso}
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="settings-fullname"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Display name
                    </label>
                    <input
                      id="settings-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-phone"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Phone number
                    </label>
                    <input
                      id="settings-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+15551234567"
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-email"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Email address
                    </label>
                    <input
                      id="settings-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={accountSaving}
                  className="inline-flex h-[48px] cursor-pointer items-center rounded-[14px] bg-[var(--forest)] px-6 text-[14px] font-semibold text-[var(--forest-ink)] disabled:opacity-60"
                >
                  {accountSaving ? "Saving profile…" : "Save account details"}
                </button>
              </form>
            </section>

            {/* Password Section: Change password or Set initial password for Google users */}
            <section
              aria-labelledby="settings-password-heading"
              className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8"
            >
              <h2 id="settings-password-heading" className="font-display text-[24px] font-bold">
                {hasPassword ? "Change password" : "Set a password"}
              </h2>
              <p className="mt-1 text-[14px] text-[var(--muted)]">
                {hasPassword
                  ? "Changing your password rotates your active cookie and signs out any other devices."
                  : "Your account was created with Google. Set a local password below if you also want to sign in with phone or email + password."}
              </p>

              {pwErr && (
                <p
                  role="alert"
                  className="mt-3 rounded-[10px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
                >
                  {pwErr}
                </p>
              )}
              {pwMsg && (
                <p
                  role="status"
                  className="mt-3 rounded-[10px] bg-[var(--mist)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--forest)]"
                >
                  {pwMsg}
                </p>
              )}

              <form onSubmit={handleChangePassword} noValidate className="mt-4 space-y-4">
                {hasPassword && (
                  <div className="max-w-md">
                    <label
                      htmlFor="settings-current-password"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Current password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="settings-current-password"
                        type={showCurrentPw ? "text" : "password"}
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] pr-11 pl-3.5 text-[14px] text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        aria-label={
                          showCurrentPw ? "Hide current password" : "Show current password"
                        }
                        onClick={() => setShowCurrentPw((v) => !v)}
                        className="absolute top-1/2 right-1.5 inline-flex h-[40px] w-[40px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-[var(--muted)] hover:bg-[var(--mist)]"
                      >
                        {showCurrentPw ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-new-password"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      New password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="settings-new-password"
                        type={showNewPw ? "text" : "password"}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] pr-11 pl-3.5 text-[14px] text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        aria-label={showNewPw ? "Hide new password" : "Show new password"}
                        onClick={() => setShowNewPw((v) => !v)}
                        className="absolute top-1/2 right-1.5 inline-flex h-[40px] w-[40px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-[var(--muted)] hover:bg-[var(--mist)]"
                      >
                        {showNewPw ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="settings-confirm-password"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Confirm new password
                    </label>
                    <input
                      id="settings-confirm-password"
                      type={showNewPw ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1.5 h-[48px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={pwSaving}
                  className="inline-flex h-[48px] cursor-pointer items-center rounded-[14px] bg-[var(--forest)] px-6 text-[14px] font-semibold text-[var(--forest-ink)] disabled:opacity-60"
                >
                  {pwSaving ? "Updating…" : hasPassword ? "Change password" : "Set password"}
                </button>
              </form>
            </section>
          </>
        )}

        {/* Saved Login & Device Memory */}
        <section
          aria-labelledby="settings-device-heading"
          className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8"
        >
          <h2 id="settings-device-heading" className="font-display text-[22px] font-bold">
            Saved Login on This Device
          </h2>
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            FitCheck AI uses your browser password manager for passwords and never saves plaintext
            passwords in local storage.
          </p>
          {savedHint ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-[14px]">
              <div>
                <span className="font-semibold text-[var(--ink)]">Saved hint: </span>
                <span className="font-mono text-[var(--muted)]">{savedHint.identifier}</span>
              </div>
              <button
                type="button"
                onClick={handleClearSavedHint}
                className="inline-flex min-h-[40px] cursor-pointer items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--mist)]"
              >
                Clear saved login
              </button>
            </div>
          ) : (
            <p className="mt-3 text-[13.5px] text-[var(--muted)]">
              No saved phone or email shortcut stored on this browser right now.
            </p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
