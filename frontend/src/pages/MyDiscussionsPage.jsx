import React, { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Card,
    Empty,
    List,
    Space,
    Spin,
    Tag,
    Typography
} from "antd";
import {
    CommentOutlined,
    DownOutlined,
    UpOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";
import QuestionDiscussion from "../components/QuestionDiscussion";

const { Title, Text, Paragraph } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function getThreadKey(courseId, questionId) {
    return `${String(courseId)}:${String(questionId)}`;
}

export default function MyDiscussionsPage() {
    const { lang } = useLanguage();
    const { userId, loading: profileLoading } = useUserProfile();
    const isBg = lang === "bg";

    const [threads, setThreads] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [expandedKey, setExpandedKey] = useState(null);

    const fetchDiscussions = useCallback(
        async ({ silent = false } = {}) => {
            if (!userId) {
                setThreads([]);
                setLoading(false);
                return;
            }

            if (!silent) setLoading(true);
            setError("");
            try {
                const res = await fetch(
                    `${API_BASE}/api/discussions/mine?userId=${encodeURIComponent(userId)}`
                );
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    throw new Error(data?.error || "Failed to load discussions");
                }
                setThreads(Array.isArray(data.threads) ? data.threads : []);
            } catch (err) {
                setError(
                    err?.message ||
                    (isBg
                        ? "Грешка при зареждане на дискусиите."
                        : "Could not load discussions.")
                );
            } finally {
                if (!silent) setLoading(false);
            }
        },
        [isBg, userId]
    );

    useEffect(() => {
        fetchDiscussions();
    }, [fetchDiscussions]);

    useEffect(() => {
        if (!userId) return;

        const handleUnreadUpdated = (payload = {}) => {
            const { courseId, questionId, unreadCount, latestComment } = payload;
            if (!courseId || !questionId) return;

            const key = getThreadKey(courseId, questionId);
            const isCurrentlyOpen = expandedKey === key;

            setThreads((prev) => {
                const idx = prev.findIndex(
                    (t) => getThreadKey(t.courseId, t.questionId) === key
                );

                if (idx === -1) {
                    fetchDiscussions({ silent: true });
                    return prev;
                }

                const nextUnread = isCurrentlyOpen
                    ? 0
                    : typeof unreadCount === "number"
                        ? unreadCount
                        : prev[idx].unreadCount;

                const updated = {
                    ...prev[idx],
                    unreadCount: nextUnread,
                    totalComments: (prev[idx].totalComments || 0) + 1,
                    latestComment: latestComment || prev[idx].latestComment
                };

                const next = [...prev];
                next.splice(idx, 1);
                return [updated, ...next];
            });

            if (isCurrentlyOpen) {
                fetch(
                    `${API_BASE}/api/discussions/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/mark-seen`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId })
                    }
                ).catch(() => { });
            }
        };

        socket.on("discussions:unreadUpdated", handleUnreadUpdated);
        return () => {
            socket.off("discussions:unreadUpdated", handleUnreadUpdated);
        };
    }, [expandedKey, fetchDiscussions, userId]);

    const handleToggleThread = async (thread) => {
        if (!thread?.courseId || !thread?.questionId) return;

        const key = getThreadKey(thread.courseId, thread.questionId);
        const willOpen = expandedKey !== key;
        setExpandedKey(willOpen ? key : null);

        if (!willOpen || !userId) return;

        setThreads((prev) =>
            prev.map((t) =>
                getThreadKey(t.courseId, t.questionId) === key
                    ? { ...t, unreadCount: 0 }
                    : t
            )
        );

        window.dispatchEvent(
            new CustomEvent("discussions:seen", {
                detail: { courseId: thread.courseId, questionId: thread.questionId }
            })
        );

        try {
            await fetch(
                `${API_BASE}/api/discussions/courses/${encodeURIComponent(thread.courseId)}/questions/${encodeURIComponent(thread.questionId)}/mark-seen`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
        } catch {
            // Non-blocking: discussion still opens
        }
    };

    const formatTimestamp = (iso) => {
        if (!iso) return "";
        try {
            return new Date(iso).toLocaleString(isBg ? "bg-BG" : "en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit"
            });
        } catch {
            return "";
        }
    };

    if (profileLoading) {
        return (
            <div className="collab-page-shell" style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    return (
        <div className="collab-page-shell">
            <div
                style={{
                    maxWidth: 920,
                    width: "100%",
                    margin: "0 auto",
                    paddingBottom: 48
                }}
            >
                <div style={{ marginBottom: 20 }}>
                    <Space align="center" size={10} style={{ marginBottom: 6 }}>
                        <CommentOutlined style={{ fontSize: 22, color: "#69b1ff" }} />
                        <Title level={3} style={{ margin: 0, color: "#ffffff" }}>
                            {isBg ? "Моите дискусии" : "My Discussions"}
                        </Title>
                    </Space>
                    <Paragraph className="collab-navy-muted" style={{ margin: 0 }}>
                        {isBg
                            ? "Тук ще намерите всички дискусии по въпроси, в които сте участвали."
                            : "These are all the question discussions you have participated in."}
                    </Paragraph>
                </div>

                {error && (
                    <Alert
                        type="error"
                        showIcon
                        message={error}
                        style={{ marginBottom: 16 }}
                    />
                )}

                {loading ? (
                    <div style={{ textAlign: "center", padding: "48px 0" }}>
                        <Spin size="large" />
                    </div>
                ) : threads.length === 0 ? (
                    <Card className="collab-navy-card">
                        <Empty
                            className="collab-navy-empty"
                            description={
                                isBg
                                    ? "Все още не сте участвали в нито една дискусия."
                                    : "You haven't participated in any discussions yet."
                            }
                        />
                    </Card>
                ) : (
                    <List
                        dataSource={threads}
                        renderItem={(thread) => {
                            const key = getThreadKey(thread.courseId, thread.questionId);
                            const isExpanded = expandedKey === key;
                            const hasUnread = (thread.unreadCount || 0) > 0;

                            return (
                                <List.Item style={{ padding: 0, marginBottom: 12 }}>
                                    <Card
                                        className="collab-navy-card"
                                        style={{
                                            width: "100%",
                                            borderColor: hasUnread
                                                ? "#1677ff"
                                                : undefined
                                        }}
                                        styles={{ body: { padding: "16px 20px" } }}
                                    >
                                        <div
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleToggleThread(thread)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    handleToggleThread(thread);
                                                }
                                            }}
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "flex-start",
                                                gap: 16,
                                                cursor: "pointer"
                                            }}
                                        >
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <Space
                                                    wrap
                                                    size={[8, 4]}
                                                    style={{ marginBottom: 6 }}
                                                >
                                                    {thread.courseTitle && (
                                                        <Tag className="collab-navy-tag-blue">
                                                            {thread.courseTitle}
                                                        </Tag>
                                                    )}
                                                    {thread.topicTitle && (
                                                        <Tag
                                                            style={{
                                                                background: "rgba(255,255,255,0.08)",
                                                                borderColor: "rgba(255,255,255,0.16)",
                                                                color: "rgba(255,255,255,0.85)"
                                                            }}
                                                        >
                                                            {thread.topicTitle}
                                                        </Tag>
                                                    )}
                                                    <Text
                                                        className="collab-navy-muted"
                                                        style={{ fontSize: 12 }}
                                                    >
                                                        {thread.totalComments || 0}{" "}
                                                        {isBg ? "коментара" : "comments"}
                                                    </Text>
                                                    {hasUnread && (
                                                        <Badge
                                                            count={thread.unreadCount}
                                                            overflowCount={99}
                                                        />
                                                    )}
                                                </Space>

                                                <Title
                                                    level={5}
                                                    style={{
                                                        margin: 0,
                                                        color: "#ffffff",
                                                        fontWeight: hasUnread ? 600 : 500
                                                    }}
                                                >
                                                    {thread.questionPrompt ||
                                                        (isBg
                                                            ? "Въпрос от дискусия"
                                                            : "Discussion question")}
                                                </Title>
                                            </div>

                                            <Space
                                                direction="vertical"
                                                align="end"
                                                size={6}
                                                style={{ flexShrink: 0 }}
                                            >
                                                <Text
                                                    className="collab-navy-muted"
                                                    style={{ fontSize: 12 }}
                                                >
                                                    {formatTimestamp(
                                                        thread.latestComment?.createdAt
                                                    )}
                                                </Text>

                                                <Button
                                                    type="text"
                                                    size="small"
                                                    className="collab-navy-ghost-btn"
                                                    icon={
                                                        isExpanded ? (
                                                            <UpOutlined />
                                                        ) : (
                                                            <DownOutlined />
                                                        )
                                                    }
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleToggleThread(thread);
                                                    }}
                                                >
                                                    {isExpanded
                                                        ? isBg
                                                            ? "Скрий"
                                                            : "Hide"
                                                        : isBg
                                                            ? "Отвори"
                                                            : "Open"}
                                                </Button>
                                            </Space>
                                        </div>

                                        {isExpanded && (
                                            <QuestionDiscussion
                                                courseId={thread.courseId}
                                                questionId={thread.questionId}
                                            />
                                        )}
                                    </Card>
                                </List.Item>
                            );
                        }}
                    />
                )}
            </div>
        </div>
    );
}