// Explicit library ownership across OAuth accounts. One local library per explicit user context; provider accounts are
// attached to it deliberately. This module is the only place that turns a server session into library metadata, and it
// NEVER merges libraries: a different account for a provider that is already attached, or an account that another
// library already owns, comes back as a `pending` choice for the person to settle (library-meta.resolveConflict).
// Network and storage are injectable so every flow is unit-testable without a browser.
import { PROVIDERS, activeLibraryId, getLibrary, attachAccount, resolveConflict, detachProvider, deleteLibraryMeta, listLibraries, ownerOf } from "./library-meta.js";
import { deleteLibraryData } from "./bookmark-store.js";

const SESSION_URL = "/api/auth/session";
const defaultFetch = (...a) => globalThis.fetch(...a);

/** Accounts a server session says are signed in right now: [{provider, accountId, handle}] (accountId is the provider's subject id). */
export function sessionAccounts(session) {
  const out = [];
  for (const id of PROVIDERS) {
    const c = session?.connections?.[id];
    if (c && c.accountId != null && String(c.accountId)) out.push({ provider: id, accountId: String(c.accountId), handle: c.handle ?? null });
  }
  return out;
}

/**
 * Attach every signed-in account to the active library. Returns `{attached, already, pending}`; `pending` holds the
 * accounts that need an explicit choice (`conflict` / `owned-elsewhere`) and were NOT attached or switched.
 */
export function syncSession(session, libraryId = activeLibraryId()) {
  const res = { attached: [], already: [], pending: [] };
  for (const acct of sessionAccounts(session)) {
    const r = attachAccount(acct, libraryId);
    if (r.status === "attached") res.attached.push(acct);
    else if (r.status === "already") res.already.push(acct);
    else if (r.status === "conflict" || r.status === "owned-elsewhere") res.pending.push({ ...acct, status: r.status, existing: r.existing ?? null, owner: r.owner ?? null });
  }
  return res;
}

/** Apply the person's explicit choice for one pending account: "switch" | "separate" | "replace". */
export function settlePending(choice, pending, libraryId = activeLibraryId()) {
  return resolveConflict(choice, { provider: pending.provider, accountId: pending.accountId, handle: pending.handle }, libraryId);
}

/** Disconnect ONE provider: clears that provider's server cookie entry and detaches it. Local saves stay. */
export async function disconnectProvider(provider, { fetchImpl = defaultFetch, libraryId = activeLibraryId() } = {}) {
  let server = null;
  try {
    const r = await fetchImpl(`${SESSION_URL}?provider=${encodeURIComponent(provider)}`, { method: "DELETE", credentials: "same-origin" });
    server = r.ok ? await r.json().catch(() => ({})) : null;
  } catch { server = null; }
  const local = detachProvider(provider, libraryId);
  return { provider, serverOk: server !== null, local: local.status, session: server };
}

/**
 * Sign out. `keepLocal: true` (default) clears the server session only; the library and its saves stay on this device
 * and remember their attached accounts. `keepLocal: false` is the shared-device option: it also clears the library.
 */
export async function signOut({ keepLocal = true, fetchImpl = defaultFetch, libraryId = activeLibraryId() } = {}) {
  let serverOk = false;
  try { serverOk = (await fetchImpl(SESSION_URL, { method: "DELETE", credentials: "same-origin" })).ok; } catch { serverOk = false; }
  const cleared = keepLocal ? null : await clearLibrary(libraryId);
  return { serverOk, keptLocal: keepLocal, cleared };
}

/** Delete/Clear a library: artifacts, entities, identities, edges and projects for that libraryId, then its metadata. */
export async function clearLibrary(libraryId = activeLibraryId()) {
  const data = await deleteLibraryData(libraryId);
  const meta = deleteLibraryMeta(libraryId);
  return { libraryId, data, meta };
}

/** Plain-language status of the local-library boundary, for the account pill / Import Sheet. */
export function boundaryStatus(libraryId = activeLibraryId()) {
  const lib = getLibrary(libraryId);
  const accounts = lib?.attachedAccounts ?? [];
  const names = accounts.map((a) => `${a.provider}${a.handle ? ` @${String(a.handle).replace(/^@/, "")}` : ""}`);
  return {
    libraryId,
    label: lib?.label ?? "This device",
    accounts,
    libraries: listLibraries().length,
    text: names.length
      ? `Saved on this device in “${lib?.label ?? "This device"}”, attached to ${names.join(", ")}. Signing out keeps these saves here unless you choose to clear them.`
      : `Saved on this device only in “${lib?.label ?? "This device"}”. No account is attached.`,
  };
}

export { ownerOf };
