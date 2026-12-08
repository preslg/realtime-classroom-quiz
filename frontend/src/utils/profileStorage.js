const STORAGE_KEY = "quiz_user_profile_v1";
const DEFAULT_API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

export function readStoredProfile() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.userId || !parsed?.recoveryCode) return null;
        return {
            userId: parsed.userId,
            recoveryCode: parsed.recoveryCode,
            displayName: parsed.displayName || ""
        };
    } catch {
        return null;
    }
}

export function saveStoredProfile(profile) {
    if (!profile?.userId || !profile?.recoveryCode) return;
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
            userId: profile.userId,
            recoveryCode: profile.recoveryCode,
            displayName: profile.displayName || ""
        })
    );
}

export function clearStoredProfile() {
    localStorage.removeItem(STORAGE_KEY);
}

export async function fetchRemoteProfile(userId, apiBase = DEFAULT_API_BASE) {
    const cleanId = String(userId || "").trim();
    if (!cleanId) return null;

    const res = await fetch(`${apiBase}/api/profile/${encodeURIComponent(cleanId)}`);
    if (res.status === 404) {
        return null;
    }

    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Failed to verify profile (${res.status})`);
    }

    return {
        userId: data.userId,
        recoveryCode: data.recoveryCode,
        displayName: data.displayName || ""
    };
}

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

    const profile = {
        userId: data.userId,
        recoveryCode: data.recoveryCode,
        displayName: data.displayName || ""
    };
    saveStoredProfile(profile);
    return profile;
}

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

    const profile = {
        userId: data.userId,
        recoveryCode: data.recoveryCode,
        displayName: data.displayName || ""
    };
    saveStoredProfile(profile);

    return {
        profile,
        courses: Array.isArray(data.courses) ? data.courses : []
    };
}