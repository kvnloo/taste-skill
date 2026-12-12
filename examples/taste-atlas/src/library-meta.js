// Library ownership metadata. One local library per explicit user context; provider accounts are attached to it
// deliberately. Nothing here ever merges two libraries: a (provider, accountId) pair belongs to at most one library, and
// a conflict is returned to the caller as a choice, never resolved silently. Pure + synchronous (localStorage only), so
// the store can read the active library id before IndexedDB opens.
export const DEFAULT_LIBRARY = "local-default";
export const META_KEY = "taste-atlas:libraries:v1";
export const PROVIDERS = ["x", "github", "google", "apple"];

const lsGet = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const lsSet = (k, v) => { try { globalThis.localStorage?.setItem(k, v); return true; } catch { return false; } };
const nowIso = () => new Date().toISOString();
const clean = (s) => String(s ?? "").trim();
export const slug = (s) => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const fresh = () => ({ v: 1, activeLibraryId: DEFAULT_LIBRARY, libraries: { [DEFAULT_LIBRARY]: { libraryId: DEFAULT_LIBRARY, label: "This device", attachedAccounts: [], createdAt: nowIso() } } });

export function readMeta() {
  let m = null;
  try { m = JSON.parse(lsGet(META_KEY) ?? "null"); } catch { m = null; }
  if (!m || typeof m !== "object" || !m.libraries || typeof m.libraries !== "object") return fresh();
  if (!m.libraries[DEFAULT_LIBRARY]) m.libraries[DEFAULT_LIBRARY] = fresh().libraries[DEFAULT_LIBRARY];
  if (!m.libraries[m.activeLibraryId]) m.activeLibraryId = DEFAULT_LIBRARY;
  for (const l of Object.values(m.libraries)) if (!Array.isArray(l.attachedAccounts)) l.attachedAccounts = [];
  return m;
}
const write = (m) => { lsSet(META_KEY, JSON.stringify(m)); return m; };

export const activeLibraryId = () => readMeta().activeLibraryId;
export const getLibrary = (id = activeLibraryId()) => readMeta().libraries[id] ?? null;
export const listLibraries = () => Object.values(readMeta().libraries);

/** Which library (if any) already holds this exact provider account. */
export function ownerOf(provider, accountId, meta = readMeta()) {
  for (const l of Object.values(meta.libraries)) if (l.attachedAccounts.some((a) => a.provider === provider && a.accountId === String(accountId))) return l.libraryId;
  return null;
}

export function createLibrary(label, { activate = true } = {}) {
  const m = readMeta();
  let id = `lib-${slug(label) || "library"}`;
  for (let n = 2; m.libraries[id]; n++) id = `lib-${slug(label) || "library"}-${n}`;
  m.libraries[id] = { libraryId: id, label: clean(label) || "Library", attachedAccounts: [], createdAt: nowIso() };
  if (activate) m.activeLibraryId = id;
  write(m);
  return m.libraries[id];
}

export function setActiveLibrary(id) {
  const m = readMeta();
  if (!m.libraries[id]) throw new Error(`no such library: ${id}`);
  m.activeLibraryId = id;
  write(m);
  return m.libraries[id];
}

export function renameLibrary(id, label) {
  const m = readMeta();
  if (!m.libraries[id]) throw new Error(`no such library: ${id}`);
  m.libraries[id].label = clean(label) || m.libraries[id].label;
  write(m);
  return m.libraries[id];
}

/**
 * Attach a signed-in account to the active library. Result `status`:
 *   attached        new (provider, accountId) added;
 *   already         it was attached before (handle refreshed);
 *   conflict        the library already has a DIFFERENT account for that provider, nothing changed (`existing`);
 *   owned-elsewhere this account belongs to another library, nothing changed (`owner`).
 * No branch merges libraries or guesses ownership from a handle or email.
 */
export function attachAccount({ provider, accountId, handle = null }, libraryId = activeLibraryId()) {
  provider = clean(provider).toLowerCase();
  accountId = clean(accountId);
  if (!PROVIDERS.includes(provider) || !accountId) return { status: "invalid" };
  const m = readMeta();
  const lib = m.libraries[libraryId];
  if (!lib) return { status: "invalid" };
  const owner = ownerOf(provider, accountId, m);
  if (owner && owner !== libraryId) return { status: "owned-elsewhere", owner, libraryId };
  const same = lib.attachedAccounts.find((a) => a.provider === provider);
  if (same && same.accountId === accountId) { same.handle = handle ?? same.handle; write(m); return { status: "already", library: lib }; }
  if (same) return { status: "conflict", existing: { ...same }, incoming: { provider, accountId, handle }, libraryId };
  lib.attachedAccounts.push({ provider, accountId, handle, attachedAt: nowIso() });
  write(m);
  return { status: "attached", library: lib };
}

/**
 * Settle a `conflict` / `owned-elsewhere` with the person's explicit choice:
 *   "separate"  create a NEW empty library for the incoming account and switch to it (the old library is untouched);
 *   "switch"    switch to the library that already owns the account (`owned-elsewhere` only);
 *   "replace"   deliberately detach the existing account from this library and attach the incoming one (saves stay).
 */
export function resolveConflict(choice, { provider, accountId, handle = null }, libraryId = activeLibraryId()) {
  provider = clean(provider).toLowerCase();
  accountId = clean(accountId);
  const m = readMeta();
  const lib = m.libraries[libraryId];
  if (!lib) return { status: "invalid" };
  if (choice === "switch") {
    const owner = ownerOf(provider, accountId, m);
    if (!owner) return { status: "invalid" };
    m.activeLibraryId = owner;
    write(m);
    return { status: "switched", library: m.libraries[owner] };
  }
  if (choice === "separate") {
    const owner = ownerOf(provider, accountId, m);
    if (owner) { m.activeLibraryId = owner; write(m); return { status: "switched", library: m.libraries[owner] }; }
    const made = createLibrary(handle ? `${handle} (${provider})` : `${provider} account`);
    return { ...attachAccount({ provider, accountId, handle }, made.libraryId), library: getLibrary(made.libraryId), created: true };
  }
  if (choice === "replace") {
    if (ownerOf(provider, accountId, m) && ownerOf(provider, accountId, m) !== libraryId) return { status: "owned-elsewhere", owner: ownerOf(provider, accountId, m) };
    lib.attachedAccounts = lib.attachedAccounts.filter((a) => a.provider !== provider);
    write(m);
    return attachAccount({ provider, accountId, handle }, libraryId);
  }
  return { status: "invalid" };
}

/** Detach one provider from a library. Local saves are not touched here. */
export function detachProvider(provider, libraryId = activeLibraryId()) {
  provider = clean(provider).toLowerCase();
  const m = readMeta();
  const lib = m.libraries[libraryId];
  if (!lib) return { status: "invalid" };
  const before = lib.attachedAccounts.length;
  lib.attachedAccounts = lib.attachedAccounts.filter((a) => a.provider !== provider);
  write(m);
  return { status: before === lib.attachedAccounts.length ? "none" : "detached", library: lib };
}

/** Drop a library's metadata (its data is cleared by the store). The default library is reset, never removed. */
export function deleteLibraryMeta(id) {
  const m = readMeta();
  if (!m.libraries[id]) return { status: "none" };
  if (id === DEFAULT_LIBRARY) m.libraries[id] = { ...fresh().libraries[DEFAULT_LIBRARY], createdAt: m.libraries[id].createdAt };
  else delete m.libraries[id];
  if (m.activeLibraryId === id) m.activeLibraryId = DEFAULT_LIBRARY;
  write(m);
  return { status: "deleted", activeLibraryId: m.activeLibraryId };
}

/** Test/support hook. */
export function _resetMeta() { lsSet(META_KEY, JSON.stringify(fresh())); }
