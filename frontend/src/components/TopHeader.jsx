import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Badge,
    Button,
    Dropdown,
    Segmented,
    Space,
    Typography
} from "antd";
import {
    DownOutlined,
    KeyOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserOutlined
} from "@ant-design/icons";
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
 * Top navigation header displaying profile menu, open proposal badge count
 * across the user's collaborative courses (keyed by `_id`), and language switcher.
 *
 * @returns {JSX.Element}
 */
export default function TopHeader() {
    const navigate = useNavigate();
    const { lang, setLang } = useLanguage();
    const { userId, displayName, loading } = useUserProfile();

    const isBg = lang === "bg";
    const [courses, setCourses] = useState([]);

    const activeSubscribedIdsRef = useRef(new Set());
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

    const subscribedIdsKey = useMemo(
        () =>
            Array.from(
                new Set(
                    courses
                        .map((c) => normalizeId(c?._id))
                        .filter(Boolean)
                )
            )
                .sort()
                .join(","),
        [courses]
    );

    useEffect(() => {
        const nextIds = subscribedIdsKey ? subscribedIdsKey.split(",") : [];
        const nextSet = new Set(nextIds);
        const prevSet = activeSubscribedIdsRef.current;

        for (const courseId of Array.from(prevSet)) {
            if (!nextSet.has(courseId)) {
                socket.emit("course:unsubscribe", { courseId });
                prevSet.delete(courseId);
            }
        }

        for (const courseId of nextSet) {
            if (!prevSet.has(courseId)) {
                socket.emit("course:subscribe", { courseId });
                prevSet.add(courseId);
            }
        }
    }, [subscribedIdsKey]);

    useEffect(() => {
        const handleReconnect = () => {
            for (const courseId of activeSubscribedIdsRef.current) {
                socket.emit("course:subscribe", { courseId });
            }
        };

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

        if (socket.connected) {
            handleReconnect();
        }

        socket.on("connect", handleReconnect);
        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", handleReconnect);
            socket.off("course:updated", handleCourseUpdated);
            for (const courseId of activeSubscribedIdsRef.current) {
                socket.emit("course:unsubscribe", { courseId });
            }
            activeSubscribedIdsRef.current.clear();
        };
    }, []);

    const openVotesCount = useMemo(
        () => courses.reduce((sum, c) => sum + countOpenProposals(c), 0),
        [courses]
    );

    const menuItems = useMemo(
        () => [
            {
                key: "profile-recovery",
                icon: <KeyOutlined />,
                label: isBg
                    ? "Профил и възстановяване"
                    : "Profile & Recovery",
                onClick: () => navigate("/profile")
            },
            {
                key: "collaborative-courses",
                icon: <TeamOutlined />,
                label: (
                    <Space size={8}>
                        <span>
                            {isBg
                                ? "Моите съвместни курсове"
                                : "My Collaborative Courses"}
                        </span>
                        {openVotesCount > 0 && (
                            <Badge count={openVotesCount} size="small" />
                        )}
                    </Space>
                ),
                onClick: () => navigate("/profile/courses")
            }
        ],
        [isBg, navigate, openVotesCount]
    );

    return (
        <header
            style={{
                width: "100%",
                background: "#ffffff",
                borderBottom: "1px solid #e8e8e8",
                padding: "10px 24px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                position: "sticky",
                top: 0,
                zIndex: 100
            }}
        >
            <Typography.Text
                strong
                onClick={() => navigate("/")}
                style={{ fontSize: 16, cursor: "pointer", userSelect: "none" }}
            >
                Quiz App
            </Typography.Text>

            <Space size="small" wrap>
                {!loading && !userId ? (
                    <Button
                        size="small"
                        type="primary"
                        ghost
                        icon={<UserAddOutlined />}
                        onClick={() => navigate("/profile/setup")}
                    >
                        {isBg ? "Профил" : "Create Profile"}
                    </Button>
                ) : (
                    <Dropdown
                        menu={{ items: menuItems }}
                        trigger={["click"]}
                        placement="bottomRight"
                        disabled={loading}
                    >
                        <Badge count={openVotesCount} size="small">
                            <Button
                                size="small"
                                icon={<UserOutlined />}
                                loading={loading}
                            >
                                <Space size={4}>
                                    <span>
                                        {displayName ||
                                            (isBg ? "Моят профил" : "My Profile")}
                                    </span>
                                    <DownOutlined style={{ fontSize: 10 }} />
                                </Space>
                            </Button>
                        </Badge>
                    </Dropdown>
                )}

                <Segmented
                    size="small"
                    value={lang}
                    onChange={setLang}
                    options={[
                        { label: "EN", value: "en" },
                        { label: "БГ", value: "bg" }
                    ]}
                />
            </Space>
        </header>
    );
}