import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Segmented, Space, Typography } from "antd";
import { MenuOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeId(value) {
    return value != null ? String(value).trim() : "";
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

/**
 * Top navigation bar that tracks live open vote counts across the user's
 * collaborative courses and exposes a mobile drawer toggle.
 *
 * @param {object} props
 * @param {number} props.openVotesCount - Current sum of open proposals.
 * @param {boolean} props.isMobile - Whether viewport is below mobile breakpoint.
 * @param {Function} props.onOpenMobileNav - Opens the mobile navigation drawer.
 */
export function TopHeaderBar({ openVotesCount, isMobile, onOpenMobileNav }) {
    const navigate = useNavigate();
    const { lang, setLang } = useLanguage();

    return (
        <header
            style={{
                width: "100%",
                background: "#ffffff",
                borderBottom: "1px solid #e8e8e8",
                padding: isMobile ? "10px 14px" : "10px 24px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                position: "sticky",
                top: 0,
                zIndex: 100
            }}
        >
            <Space size={10}>
                {isMobile && (
                    <Badge count={openVotesCount} size="small">
                        <Button
                            size="small"
                            icon={<MenuOutlined />}
                            onClick={onOpenMobileNav}
                            aria-label="Open navigation menu"
                        />
                    </Badge>
                )}

                <Typography.Text
                    strong
                    onClick={() => navigate("/")}
                    style={{ fontSize: 16, cursor: "pointer", userSelect: "none" }}
                >
                    Quiz App
                </Typography.Text>
            </Space>

            <Segmented
                size="small"
                value={lang}
                onChange={setLang}
                options={[
                    { label: "EN", value: "en" },
                    { label: "БГ", value: "bg" }
                ]}
            />
        </header>
    );
}

/**
 * Hook that keeps the user's collaborative courses and open vote count
 * synchronized with `course:updated`, `courses:refresh`, and `course:user-synced`.
 */
export function useHeaderOpenVotesCount() {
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
                    console.error("Failed to load courses for header badge:", err);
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