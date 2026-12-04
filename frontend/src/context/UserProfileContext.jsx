import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState
} from "react";
import {
    initGuestProfile,
    readStoredProfile,
    recoverGuestProfile
} from "../utils/profileStorage";

const UserProfileContext = createContext({
    profile: null,
    userId: "",
    recoveryCode: "",
    displayName: "Student",
    loading: true,
    recovering: false,
    error: "",
    recoveredCourses: [],
    refreshInit: async () => null,
    recoverProfile: async () => null,
    clearError: () => { }
});

export function UserProfileProvider({ children }) {
    const [profile, setProfile] = useState(() => readStoredProfile());
    const [recoveredCourses, setRecoveredCourses] = useState([]);
    const [loading, setLoading] = useState(() => !readStoredProfile());
    const [recovering, setRecovering] = useState(false);
    const [error, setError] = useState("");

    const refreshInit = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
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
        if (!profile) {
            refreshInit();
        }
    }, [profile, refreshInit]);

    const recoverProfile = useCallback(async (recoveryCode) => {
        const trimmed = String(recoveryCode || "").trim().toUpperCase();
        if (!trimmed) {
            setError("Please enter a recovery code.");
            return null;
        }

        setRecovering(true);
        setError("");
        try {
            const result = await recoverGuestProfile(trimmed);
            setProfile(result.profile);
            setRecoveredCourses(result.courses);
            return result;
        } catch (err) {
            setError(err?.message || "Failed to recover profile");
            return null;
        } finally {
            setRecovering(false);
        }
    }, []);

    return (
        <UserProfileContext.Provider
            value={{
                profile,
                userId: profile?.userId || "",
                recoveryCode: profile?.recoveryCode || "",
                displayName: profile?.displayName || "Student",
                loading,
                recovering,
                error,
                recoveredCourses,
                refreshInit,
                recoverProfile,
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