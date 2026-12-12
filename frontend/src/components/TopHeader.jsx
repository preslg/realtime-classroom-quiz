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

function normalizeSlug(rawSlug) {
    return typeof rawSlug === "string" ? rawSlug.trim().toLowerCase() : "";
}

function getCourseSlug(course) {
    return course?.slug || course?.id;
}

function countOpenProposals(course) {
    if (!course) return 0;
    if (Array.isArray(course.proposals)) {
        return course.proposals.filter((p) => p?.status === "open").length;
    }
    return typeof course.openProposalCount === "number"
        ? course.openProposalCount
        : 0;
}

export default function TopHeader() {
    const navigate = useNavigate();
    const { lang, setLang } = useLanguage();
    const { userId, displayName, loading } = useUserProfile();

    const isBg = lang === "bg";
    const [courses, setCourses] = useState([]);

    // Tracks currently active Socket.io course room subscriptions for diffing
    const activeSubscribedSlugsRef = useRef(new Set());

    // Fetch only the user's collaborative courses from the dedicated /api/my-courses endpoint
    const fetchUserCourses = useCallback(
        async (signal) => {
            if (!userId) {
                setCourses([]);
                return;
            }
            try {
                const url = new URL(`${API_BASE}/api/my-courses`);
                url.searchParams.set("userId", userId);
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

    const subscribedSlugs = useMemo(
        () =>
            Array.from(
                new Set(
                    courses
                        .map((c) => normalizeSlug(getCourseSlug(c)))
                        .filter(Boolean)
                )
            ).sort(),
        [courses]
    );

    // Diff active room subscriptions so unchanged rooms stay subscribed without churn
    useEffect(() => {
        const nextSet = new Set(subscribedSlugs);
        const prevSet = activeSubscribedSlugsRef.current;

        for (const slug of prevSet) {
            if (!nextSet.has(slug)) {
                socket.emit("course:unsubscribe", { slug });
                prevSet.delete(slug);
            }
        }

        for (const slug of nextSet) {
            if (!prevSet.has(slug)) {
                socket.emit("course:subscribe", { slug });
                prevSet.add(slug);
            }
        }
    }, [subscribedSlugs]);

    // Re-subscribe to all currently tracked course rooms on socket reconnect
    useEffect(() => {
        const handleReconnect = () => {
            for (const slug of activeSubscribedSlugsRef.current) {
                socket.emit("course:subscribe", { slug });
            }
        };

        const handleCourseUpdated = (payload = {}) => {
            const updatedSlug = normalizeSlug(payload.slug);
            const incoming = payload.course;
            if (!updatedSlug || !incoming) return;

            setCourses((prev) => {
                // Remove course from badge tracking if user is no longer a member
                if (
                    userId &&
                    Array.isArray(incoming.members) &&
                    !incoming.members.some((m) => m?.userId === userId)
                ) {
                    return prev.filter(
                        (existing) => normalizeSlug(getCourseSlug(existing)) !== updatedSlug
                    );
                }

                return prev.map((existing) =>
                    normalizeSlug(getCourseSlug(existing)) === updatedSlug
                        ? { ...existing, ...incoming }
                        : existing
                );
            });
        };

        socket.on("connect", handleReconnect);
        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", handleReconnect);
            socket.off("course:updated", handleCourseUpdated);
            for (const slug of activeSubscribedSlugsRef.current) {
                socket.emit("course:unsubscribe", { slug });
            }
            activeSubscribedSlugsRef.current.clear();
        };
    }, [userId]);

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