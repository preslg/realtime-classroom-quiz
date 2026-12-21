import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState
} from "react";
import { useUserProfile } from "./UserProfileContext";
import { socket } from "../socket";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeId(value) {
    return value != null ? String(value).trim() : "";
}

export function getDiscussionThreadKey(courseId, questionId) {
    return `${normalizeId(courseId)}:${normalizeId(questionId)}`;
}

const DiscussionUnreadContext = createContext({
    unreadByThread: new Map(),
    totalUnread: 0,
    loading: false,
    refreshUnread: async () => {},
    markThreadSeen: async () => {},
    setThreadUnread: () => {}
});

export function DiscussionUnreadProvider({ children }) {
    const { userId, loading: profileLoading } = useUserProfile();
    const [unreadByThread, setUnreadByThread] = useState(() => new Map());
    const [fallbackTotal, setFallbackTotal] = useState(0);
    const [loading, setLoading] = useState(false);

    const refreshUnread = useCallback(async (signal) => {
        const cleanUserId = normalizeId(userId);
        if (!cleanUserId) {
            setUnreadByThread(new Map());
            setFallbackTotal(0);
            return;
        }

        setLoading(true);
        try {
            const url = new URL(`${API_BASE}/api/discussions/unread-count`);
            url.searchParams.set("userId", cleanUserId);
            const res = await fetch(url.toString(), { signal });
            if (!res.ok) return;

            const data = await res.json();
            if (signal?.aborted) return;

            if (Array.isArray(data.threads)) {
                const nextMap = new Map();
                for (const t of data.threads) {
                    const key = getDiscussionThreadKey(t?.courseId, t?.questionId);
                    if (key !== ":") {
                        nextMap.set(key, Math.max(0, Number(t?.unreadCount) || 0));
                    }
                }
                setUnreadByThread(nextMap);
                setFallbackTotal(0);
            } else {
                setUnreadByThread(new Map());
                setFallbackTotal(Math.max(0, Number(data?.totalUnread) || 0));
            }
        } catch (err) {
            if (err?.name !== "AbortError") {
                console.error("Failed to load unread discussion count:", err);
            }
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        refreshUnread(controller.signal);
        return () => controller.abort();
    }, [profileLoading, refreshUnread]);

    const setThreadUnread = useCallback((courseId, questionId, count) => {
        const key = getDiscussionThreadKey(courseId, questionId);
        if (key === ":") return;

        setUnreadByThread((prev) => {
            const next = new Map(prev);
            next.set(key, Math.max(0, Number(count) || 0));
            return next;
        });
    }, []);

    const markThreadSeen = useCallback(async (courseId, questionId) => {
        const cleanUserId = normalizeId(userId);
        const cleanCourseId = normalizeId(courseId);
        const cleanQuestionId = normalizeId(questionId);
        if (!cleanUserId || !cleanCourseId || !cleanQuestionId) return;

        setThreadUnread(cleanCourseId, cleanQuestionId, 0);

        try {
            await fetch(
                `${API_BASE}/api/discussions/courses/${encodeURIComponent(cleanCourseId)}/questions/${encodeURIComponent(cleanQuestionId)}/mark-seen`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId: cleanUserId })
                }
            );
        } catch {
            // Non-blocking: optimistic clear stays until next sync
        }
    }, [setThreadUnread, userId]);

    useEffect(() => {
        const cleanUserId = normalizeId(userId);
        if (!cleanUserId) return;

        const handleUnreadUpdated = (payload = {}) => {
            const key = getDiscussionThreadKey(payload?.courseId, payload?.questionId);
            if (key === ":") {
                refreshUnread();
                return;
            }

            if (typeof payload?.unreadCount === "number") {
                setFallbackTotal(0);
                setUnreadByThread((prev) => {
                    const next = new Map(prev);
                    next.set(key, Math.max(0, payload.unreadCount));
                    return next;
                });
            } else {
                refreshUnread();
            }
        };

        const handleReconnectSync = () => {
            refreshUnread();
        };

        socket.on("discussions:unreadUpdated", handleUnreadUpdated);
        socket.on("connect", handleReconnectSync);

        return () => {
            socket.off("discussions:unreadUpdated", handleUnreadUpdated);
            socket.off("connect", handleReconnectSync);
        };
    }, [refreshUnread, userId]);

    const totalUnread = useMemo(() => {
        if (unreadByThread.size > 0) {
            let sum = 0;
            for (const count of unreadByThread.values()) {
                sum += Number(count) || 0;
            }
            return sum;
        }
        return fallbackTotal;
    }, [fallbackTotal, unreadByThread]);

    return (
        <DiscussionUnreadContext.Provider
            value={{
                unreadByThread,
                totalUnread,
                loading,
                refreshUnread,
                markThreadSeen,
                setThreadUnread
            }}
        >
            {children}
        </DiscussionUnreadContext.Provider>
    );
}

export function useDiscussionUnread() {
    return useContext(DiscussionUnreadContext);
}