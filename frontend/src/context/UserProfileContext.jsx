import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState
} from "react";
import {
    clearStoredProfile,
    fetchRemoteProfile,
    initGuestProfile,
    readStoredProfile,
    recoverGuestProfile,
    saveStoredProfile
} from "../utils/profileStorage";

const UserProfileContext = createContext({
    profile: null,
    userId: "",
    recoveryCode: "",
    displayName: "",
    loading: true,
    recovering: false,
    error: "",
    recoveredCourses: [],
    refreshInit: async () => null,
    recoverProfile: async () => null,
    setDisplayName: () => {},
    clearError: () => {}
});

export function UserProfileProvider({ children }) {
    const [profile, setProfile] = useState(() => readStoredProfile());
    const [recoveredCourses, setRecoveredCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [recovering, setRecovering] = useState(false);
    const [error, setError] = useState("");

    const syncOrInitProfile = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const stored = readStoredProfile();
            if (stored?.userId) {
                const remote = await fetchRemoteProfile(stored.userId);
                if (remote) {
                    saveStoredProfile(remote);
                    setProfile(remote);
                    return remote;
                }
                // Profile was deleted from MongoDB; clear stale local storage
                clearStoredProfile();
                setProfile(null);
            }

            const created = await initGuestProfile();
            setProfile(created);
            return created;
        } catch (err) {
            setError(err?.message || "Failed to initialize guest profile");
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        syncOrInitProfile();
    }, [syncOrInitProfile]);

    const recoverProfile = useCallback(async (recoveryCode) => {
        const trimmed = String(recoveryCode || "").trim().toUpperCase();
        if (!trimmed) {
            const msg = "Please enter a recovery code.";
            setError(msg);
            throw new Error(msg);
        }

        setRecovering(true);
        setError("");
        try {
            const result = await recoverGuestProfile(trimmed);
            setProfile(result.profile);
            setRecoveredCourses(result.courses);
            return result;
        } catch (err) {
            const msg = err?.message || "Failed to recover profile";
            setError(msg);
            throw new Error(msg);
        } finally {
            setRecovering(false);
        }
    }, []);

    const setDisplayName = useCallback((nextName) => {
        const cleanName = String(nextName || "").trim();
        if (!cleanName) return;
        setProfile((prev) => {
            const current = prev || readStoredProfile();
            if (!current) return prev;
            const updated = {
                ...current,
                displayName: cleanName
            };
            saveStoredProfile(updated);
            return updated;
        });
    }, []);

    return (
        <UserProfileContext.Provider
            value={{
                profile,
                userId: profile?.userId || "",
                recoveryCode: profile?.recoveryCode || "",
                displayName: profile?.displayName || "",
                loading,
                recovering,
                error,
                recoveredCourses,
                refreshInit: syncOrInitProfile,
                recoverProfile,
                setDisplayName,
                clearError: () => setError("")
            }}
        >
            {children}
        </UserProfileContext.Provider>
    );
}

export function useUserProfile() {
    return useContext(UserProfileContext);
}