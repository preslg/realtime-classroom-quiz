import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";
import { CollaborativeInlineNav } from "./CollaborativeInlineNav";

const COLLAPSED_STORAGE_KEY = "quiz_app_inline_nav_collapsed";
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeId(value) {
    return value != null ? String(value).trim() : "";
}

function getDiscussionThreadKey(courseId, questionId) {
    return `${normalizeId(courseId)}:${normalizeId(questionId)}`;
}

function countOpenProposals(course) {
    if (!course) return 0;
    if (Array.isArray(course.proposals)) {
        return course.proposals.filter((p) => p?.status === "open").length;
    }
    return typeof course.openProposalCount === "number" && course.openProposalCount > 0
        ? course.openProposalCount
        : 0;
}

function useIsMobile(breakpoint = 768) {
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== "undefined"
            ? window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches
            : false
    );

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
        const update = () => setIsMobile(mq.matches);
        update();
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, [breakpoint]);

    return isMobile;
}

function useIsCompactScreen(breakpoint = 992) {
    const [isCompact, setIsCompact] = useState(() =>
        typeof window !== "undefined"
            ? window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches
            : false
    );

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
        const update = () => setIsCompact(mq.matches);
        update();
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, [breakpoint]);

    return isCompact;
}

function useOpenVotesCount() {
    const { userId, loading } = useUserProfile();
    const [courses, setCourses] = useState([]);

    const userIdRef = useRef(normalizeId(userId));
    userIdRef.current = normalizeId(userId);

    const fetchUserCourses = useCallback(
        async (signal) => {
            const cleanUserId = normalizeId(userId);
            if (!cleanUserId) {
                setCourses([]);
                return;
            }
            try {
                const url = new URL(`${API_BASE}/api/my-courses`);
                url.searchParams.set("userId", cleanUserId);
                const res = await fetch(url.toString(), { signal });
                if (!res.ok) return;
                const data = await res.json();
                if (!signal?.aborted) {
                    setCourses(Array.isArray(data.courses) ? data.courses : []);
                }
            } catch (err) {
                if (err?.name !== "AbortError") {
                    console.error("Failed to load courses for nav badge:", err);
                }
            }
        },
        [userId]
    );

    useEffect(() => {
        if (loading) return;
        const controller = new AbortController();
        fetchUserCourses(controller.signal);
        return () => controller.abort();
    }, [loading, fetchUserCourses]);

    useEffect(() => {
        const handleCourseUpdated = (payload = {}) => {
            const incoming = payload.course;
            const updatedId = normalizeId(incoming?._id) || normalizeId(payload.courseId);
            if (!updatedId || !incoming) return;

            const currentUserId = userIdRef.current;

            setCourses((prev) => {
                if (
                    currentUserId &&
                    Array.isArray(incoming.members) &&
                    !incoming.members.some((m) => normalizeId(m?.userId) === currentUserId)
                ) {
                    return prev.filter((existing) => normalizeId(existing._id) !== updatedId);
                }

                const hasProposalsArray = Array.isArray(incoming.proposals);
                const computedOpenCount = hasProposalsArray
                    ? incoming.proposals.filter((p) => p?.status === "open").length
                    : typeof incoming.openProposalCount === "number"
                        ? incoming.openProposalCount
                        : 0;

                const exists = prev.some((existing) => normalizeId(existing._id) === updatedId);
                if (!exists) {
                    return [
                        ...prev,
                        {
                            ...incoming,
                            _id: updatedId,
                            openProposalCount: computedOpenCount
                        }
                    ];
                }

                return prev.map((existing) => {
                    if (normalizeId(existing._id) !== updatedId) return existing;
                    return {
                        ...existing,
                        ...incoming,
                        _id: updatedId,
                        openProposalCount: computedOpenCount
                    };
                });
            });
        };

        const handleRefresh = () => {
            fetchUserCourses();
        };

        socket.on("course:updated", handleCourseUpdated);
        window.addEventListener("courses:refresh", handleRefresh);
        window.addEventListener("course:user-synced", handleRefresh);

        return () => {
            socket.off("course:updated", handleCourseUpdated);
            window.removeEventListener("courses:refresh", handleRefresh);
            window.removeEventListener("course:user-synced", handleRefresh);
        };
    }, [fetchUserCourses]);

    return useMemo(
        () => courses.reduce((sum, c) => sum + countOpenProposals(c), 0),
        [courses]
    );
}

function useUnreadDiscussionsCount() {
    const { userId, loading } = useUserProfile();
    const [unreadByThread, setUnreadByThread] = useState(() => new Map());
    const [fallbackTotal, setFallbackTotal] = useState(0);

    const fetchUnreadSummary = useCallback(
        async (signal) => {
            const cleanUserId = normalizeId(userId);
            if (!cleanUserId) {
                setUnreadByThread(new Map());
                setFallbackTotal(0);
                return;
            }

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
                            nextMap.set(key, Number(t?.unreadCount) || 0);
                        }
                    }
                    setUnreadByThread(nextMap);
                    setFallbackTotal(0);
                } else {
                    setUnreadByThread(new Map());
                    setFallbackTotal(Number(data?.totalUnread) || 0);
                }
            } catch (err) {
                if (err?.name !== "AbortError") {
                    console.error("Failed to load unread discussion count:", err);
                }
            }
        },
        [userId]
    );

    useEffect(() => {
        if (loading) return;
        const controller = new AbortController();
        fetchUnreadSummary(controller.signal);
        return () => controller.abort();
    }, [loading, fetchUnreadSummary]);

    useEffect(() => {
        const cleanUserId = normalizeId(userId);
        if (!cleanUserId) return;

        const handleUnreadUpdated = (payload = {}) => {
            const key = getDiscussionThreadKey(payload?.courseId, payload?.questionId);
            if (key === ":") {
                fetchUnreadSummary();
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
                fetchUnreadSummary();
            }
        };

        const handleThreadSeen = (event) => {
            const detail = event?.detail || {};
            const key = getDiscussionThreadKey(detail.courseId, detail.questionId);
            if (key === ":") return;

            setUnreadByThread((prev) => {
                if (!prev.has(key)) return prev;
                const next = new Map(prev);
                next.set(key, 0);
                return next;
            });
        };

        const handleReconnectSync = () => {
            fetchUnreadSummary();
        };

        socket.on("discussions:unreadUpdated", handleUnreadUpdated);
        socket.on("connect", handleReconnectSync);
        window.addEventListener("discussions:seen", handleThreadSeen);

        return () => {
            socket.off("discussions:unreadUpdated", handleUnreadUpdated);
            socket.off("connect", handleReconnectSync);
            window.removeEventListener("discussions:seen", handleThreadSeen);
        };
    }, [fetchUnreadSummary, userId]);

    return useMemo(() => {
        if (unreadByThread.size > 0) {
            let sum = 0;
            for (const count of unreadByThread.values()) {
                sum += Number(count) || 0;
            }
            return sum;
        }
        return fallbackTotal;
    }, [fallbackTotal, unreadByThread]);
}

/**
 * Main application layout without a top header bar, pairing the collapsible
 * inline navigation (or mobile drawer) with the active route outlet.
 *
 * @param {object} [props]
 * @param {React.ReactNode} [props.children] - Optional explicit children instead of `<Outlet />`.
 * @returns {JSX.Element}
 */
export default function AppLayout({ children }) {
    const { pathname } = useLocation();
    const isMobile = useIsMobile(768);
    const isCompact = useIsCompactScreen(992);
    const openVotesCount = useOpenVotesCount();
    const unreadDiscussionsCount = useUnreadDiscussionsCount();

    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(() => {
        if (typeof window === "undefined") return false;
        const saved = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
        if (saved === "true") return true;
        if (saved === "false") return false;
        return window.matchMedia("(max-width: 991px)").matches;
    });

    useEffect(() => {
        if (typeof window === "undefined") return;
        const saved = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
        if (saved === null && isCompact) {
            setCollapsed(true);
        }
    }, [isCompact]);

    const handleToggleCollapsed = () => {
        setCollapsed((prev) => {
            const next = !prev;
            if (typeof window !== "undefined") {
                window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(next));
            }
            return next;
        });
    };

    useEffect(() => {
        if (!isMobile) {
            setMobileDrawerOpen(false);
        }
    }, [isMobile]);

    const hideNav =
        pathname.startsWith("/teacher") ||
        pathname.startsWith("/student");

    return (
        <div
            style={{
                minHeight: "100vh",
                display: "flex",
                alignItems: "stretch",
                background: "#f0f2f5",
                minWidth: 0
            }}
        >
            {!hideNav && (
                <CollaborativeInlineNav
                    openVotesCount={openVotesCount}
                    unreadDiscussionsCount={unreadDiscussionsCount}
                    isMobile={isMobile}
                    open={mobileDrawerOpen}
                    onClose={() => setMobileDrawerOpen(false)}
                    collapsed={collapsed}
                    onToggleCollapsed={handleToggleCollapsed}
                    onOpenMobileNav={() => setMobileDrawerOpen(true)}
                />
            )}

            <main style={{ flex: 1, minWidth: 0 }}>
                {children ?? <Outlet />}
            </main>
        </div>
    );
}