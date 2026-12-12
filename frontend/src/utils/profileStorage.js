const STORAGE_KEY = "quiz_user_profile_v1";
const DEFAULT_API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Checks whether a value is a valid 24-character hex MongoDB ObjectId string.
 *
 * @param {unknown} value - Candidate profile ID.
 * @returns {boolean}
 */
function isValidObjectId(value) {
    return typeof value === "string" && OBJECT_ID_REGEX.test(value.trim());
}

/**
 * Extracts and normalizes a profile object containing `_id`, `recoveryCode`, and `displayName`.
 *
 * @param {object|null|undefined} raw - Raw stored or API response payload.
 * @returns {{ _id: string, recoveryCode: string, displayName: string } | null}
 */
function normalizeProfilePayload(raw) {
    const source = raw?.profile && typeof raw.profile === "object" ? raw.profile : raw;
    const id = source?._id != null ? String(source._id).trim() : "";
    const recoveryCode = source?.recoveryCode ? String(source.recoveryCode).trim() : "";

    if (!isValidObjectId(id) || !recoveryCode) {
        return null;
    }

    return {
        _id: id,
        recoveryCode,
        displayName: typeof source.displayName === "string" ? source.displayName : ""
    };
}

/**
 * Reads and validates the user profile from `localStorage`.
 *
 * @returns {{ _id: string, recoveryCode: string, displayName: string } | null}
 */
export function readStoredProfile() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return normalizeProfilePayload(JSON.parse(raw));
    } catch {
        return null;
    }
}

/**
 * Persists a valid user profile (`_id` + `recoveryCode`) to `localStorage`.
 *
 * @param {object|null|undefined} profile - Profile object to store.
 * @returns {void}
 */
export function saveStoredProfile(profile) {
    const normalized = normalizeProfilePayload(profile);
    if (!normalized) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
}

/**
 * Removes the stored user profile from `localStorage`.
 *
 * @returns {void}
 */
export function clearStoredProfile() {
    localStorage.removeItem(STORAGE_KEY);
}

/**
 * Fetches a profile by MongoDB `_id` from the backend.
 *
 * @param {string} profileId - 24-hex profile `_id`.
 * @param {string} [apiBase=DEFAULT_API_BASE] - Backend base URL.
 * @returns {Promise<{ _id: string, recoveryCode: string, displayName: string } | null>}
 */
export async function fetchRemoteProfile(profileId, apiBase = DEFAULT_API_BASE) {
    const cleanId = String(profileId || "").trim();
    if (!isValidObjectId(cleanId)) return null;

    const res = await fetch(`${apiBase}/api/profile/${encodeURIComponent(cleanId)}`);
    if (res.status === 404) {
        return null;
    }

    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Failed to verify profile (${res.status})`);
    }

    return normalizeProfilePayload(data);
}

/**
 * Initializes a new guest profile on the backend and saves it locally.
 *
 * @param {string} [displayName=""] - Optional initial display name.
 * @param {string} [apiBase=DEFAULT_API_BASE] - Backend base URL.
 * @returns {Promise<{ _id: string, recoveryCode: string, displayName: string }>}
 */
export async function initGuestProfile(displayName = "", apiBase = DEFAULT_API_BASE) {
    const res = await fetch(`${apiBase}/api/profile/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(displayName ? { displayName } : {})
    });

    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Failed to initialize profile (${res.status})`);
    }

    const profile = normalizeProfilePayload(data);
    if (!profile) {
        throw new Error("Server returned profile without a valid _id");
    }

    saveStoredProfile(profile);
    return profile;
}

/**
 * Recovers an existing profile by recovery code and saves it locally.
 *
 * @param {string} recoveryCode - Profile recovery code.
 * @param {string} [apiBase=DEFAULT_API_BASE] - Backend base URL.
 * @returns {Promise<{ profile: { _id: string, recoveryCode: string, displayName: string }, courses: Array<object> }>}
 */
export async function recoverGuestProfile(recoveryCode, apiBase = DEFAULT_API_BASE) {
    const cleanCode = String(recoveryCode || "").trim().toUpperCase();
    const res = await fetch(`${apiBase}/api/profile/recover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recoveryCode: cleanCode })
    });

    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Failed to recover profile (${res.status})`);
    }

    const profile = normalizeProfilePayload(data);
    if (!profile) {
        throw new Error("Recovered profile missing a valid _id");
    }

    saveStoredProfile(profile);

    return {
        profile,
        courses: Array.isArray(data.courses) ? data.courses : []
    };
}