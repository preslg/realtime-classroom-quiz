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
import { socket } from "../socket";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Checks whether a value is a valid 24-character hex MongoDB ObjectId string.
 *
 * @param {unknown} value - Candidate identifier.
 * @returns {boolean}
 */
function isValidObjectIdString(value) {
    return typeof value === "string" && OBJECT_ID_REGEX.test(value.trim());
}

const UserProfileContext = createContext({
    profile: null,
    userId: "",
    recoveryCode: "",
    displayName: "",
    loading: true,
    creating: false,
    recovering: false,
    error: "",
    recoveredCourses: [],
    verifyProfile: async () => null,
    refreshInit: async () => null,
    createProfile: async () => null,
    recoverProfile: async () => null,
    clearProfile: () => { },
    setDisplayName: () => { },
    clearError: () => { }
});

/**
 * Provides user profile state backed by MongoDB `_id` (`profile._id`) and
 * browser storage, exposing `userId` as `profile?._id || ""`.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children - Child tree.
 * @returns {JSX.Element}
 */
export function UserProfileProvider({ children }) {
    const [profile, setProfile] = useState(() => {
        const stored = readStoredProfile();
        return isValidObjectIdString(stored?._id) ? stored : null;
    });
    const [recoveredCourses, setRecoveredCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [recovering, setRecovering] = useState(false);
    const [error, setError] = useState("");

    const verifyStoredProfile = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const stored = readStoredProfile();
            const storedId = stored?._id;
            if (!isValidObjectIdString(storedId)) {
                clearStoredProfile();
                setProfile(null);
                return null;
            }

            const remote = await fetchRemoteProfile(storedId.trim());
            if (remote?._id && isValidObjectIdString(String(remote._id))) {
                const normalized = { ...remote, _id: String(remote._id) };
                saveStoredProfile(normalized);
                setProfile(normalized);
                return normalized;
            }

            clearStoredProfile();
            setProfile(null);
            return null;
        } catch (err) {
            setError(err?.message || "Failed to verify profile");
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        verifyStoredProfile();
    }, [verifyStoredProfile]);

    const createProfile = useCallback(async () => {
        setCreating(true);
        setError("");
        try {
            const created = await initGuestProfile();
            if (!created?._id || !isValidObjectIdString(String(created._id))) {
                throw new Error("Server returned profile without a valid _id");
            }
            const normalized = { ...created, _id: String(created._id) };
            saveStoredProfile(normalized);
            setProfile(normalized);
            return normalized;
        } catch (err) {
            const msg = err?.message || "Failed to initialize guest profile";
            setError(msg);
            throw new Error(msg);
        } finally {
            setCreating(false);
        }
    }, []);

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
            const recovered = result?.profile;
            if (!recovered?._id || !isValidObjectIdString(String(recovered._id))) {
                throw new Error("Recovered profile missing a valid _id");
            }
            const normalized = { ...recovered, _id: String(recovered._id) };
            saveStoredProfile(normalized);
            setProfile(normalized);
            setRecoveredCourses(Array.isArray(result.courses) ? result.courses : []);
            return { ...result, profile: normalized };
        } catch (err) {
            const msg = err?.message || "Failed to recover profile";
            setError(msg);
            throw new Error(msg);
        } finally {
            setRecovering(false);
        }
    }, []);

    const clearProfile = useCallback(() => {
        clearStoredProfile();
        setProfile(null);
        setRecoveredCourses([]);
        setError("");
    }, []);

    const setDisplayName = useCallback((nextName) => {
        const cleanName = String(nextName || "").trim();
        if (!cleanName) return;
        setProfile((prev) => {
            const current = prev || readStoredProfile();
            if (!current?._id) return prev;
            const updated = {
                ...current,
                _id: String(current._id),
                displayName: cleanName
            };
            saveStoredProfile(updated);
            return updated;
        });
    }, []);

    const resolvedUserId = profile?._id ? String(profile._id) : "";

    useEffect(() => {
        if (loading) return;

        const emitSync = () => {
            socket.emit("course:syncUser", { userId: resolvedUserId });
            socket.emit("discussions:syncUser", { userId: resolvedUserId });
        };

        if (socket.connected) {
            emitSync();
        }

        socket.on("connect", emitSync);
        return () => {
            socket.off("connect", emitSync);
        };
    }, [loading, resolvedUserId]);

    return (
        <UserProfileContext.Provider
            value={{
                profile,
                userId: resolvedUserId,
                recoveryCode: profile?.recoveryCode || "",
                displayName: profile?.displayName || "",
                loading,
                creating,
                recovering,
                error,
                recoveredCourses,
                verifyProfile: verifyStoredProfile,
                refreshInit: verifyStoredProfile,
                createProfile,
                recoverProfile,
                clearProfile,
                setDisplayName,
                clearError: () => setError("")
            }}
        >
            {children}
        </UserProfileContext.Provider>
    );
}

/**
 * Hook for accessing `UserProfileContext`.
 *
 * @returns {object}
 */
export function useUserProfile() {
    return useContext(UserProfileContext);
}