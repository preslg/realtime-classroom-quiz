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
    CheckCircleFilled,
    CommentOutlined,
    DownOutlined,
    UpOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import {
    getDiscussionThreadKey,
    useDiscussionUnread
} from "../context/DiscussionUnreadContext";
import { socket } from "../socket";
import QuestionDiscussion from "../components/QuestionDiscussion";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function getThreadOptions(thread) {
    const raw = Array.isArray(thread?.options) ? thread.options : [];
    return raw
        .map((opt, idx) => ({
            id: opt?._id ? String(opt._id) : String(idx),
            label: String.fromCharCode(65 + idx),
            text: String(opt?.text || "").trim(),
            isCorrect: Boolean(opt?.isCorrect),
            explanation: String(opt?.explanation || "").trim()
        }))
        .filter((opt) => opt.text.length > 0);
}

export default function MyDiscussionsPage() {
    const { lang } = useLanguage();
    const { userId, loading: profileLoading } = useUserProfile();
    const { markThreadSeen } = useDiscussionUnread();
    const isBg = lang === "bg";

    const [threads, setThreads] = useState([]);
    const [courseDiscussions, setCourseDiscussions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [expandedKey, setExpandedKey] = useState(null);
    const [showAnswersFor, setShowAnswersFor] = useState(null);

    const fetchDiscussions = useCallback(
        async ({ silent = false } = {}) => {
            if (!userId) {
                setThreads([]);
                setCourseDiscussions([]);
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
                if (!res.ok) throw new Error(data?.error || "Failed to load discussions");

                setThreads(Array.isArray(data.threads) ? data.threads : []);
                setCourseDiscussions(
                    Array.isArray(data.courseDiscussions) ? data.courseDiscussions : []
                );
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

        const handleUnreadUpdated = ({ courseId, questionId, unreadCount } = {}) => {
            if (!courseId || !questionId) return;
            const key = getDiscussionThreadKey(courseId, questionId);
            const isOpen = expandedKey === key;

            let matched = false;
            setThreads((prev) => {
                const idx = prev.findIndex(
                    (t) => getDiscussionThreadKey(t.courseId, t.questionId) === key
                );
                if (idx === -1) return prev;
                matched = true;

                const updated = {
                    ...prev[idx],
                    unreadCount: isOpen
                        ? 0
                        : typeof unreadCount === "number"
                            ? unreadCount
                            : prev[idx].unreadCount,
                    totalComments: (prev[idx].totalComments || 0) + 1
                };
                const next = [...prev];
                next.splice(idx, 1);
                return [updated, ...next];
            });

            if (!matched) fetchDiscussions({ silent: true });
            if (isOpen) markThreadSeen(courseId, questionId);
        };

        socket.on("discussions:unreadUpdated", handleUnreadUpdated);
        return () => socket.off("discussions:unreadUpdated", handleUnreadUpdated);
    }, [expandedKey, fetchDiscussions, markThreadSeen, userId]);

    const handleToggleThread = async (thread, isParticipating) => {
        if (!thread?.courseId || !thread?.questionId) return;
        const key = getDiscussionThreadKey(thread.courseId, thread.questionId);
        const willOpen = expandedKey !== key;
        setExpandedKey(willOpen ? key : null);
        if (!willOpen) setShowAnswersFor(null);

        if (!willOpen || !isParticipating || !userId) return;

        setThreads((prev) =>
            prev.map((t) =>
                getDiscussionThreadKey(t.courseId, t.questionId) === key
                    ? { ...t, unreadCount: 0 }
                    : t
            )
        );
        await markThreadSeen(thread.courseId, thread.questionId);
    };

    const renderSection = (title, items, isParticipating, emptyText, subtitle = "") => (
        <section style={{ marginBottom: isParticipating ? 32 : 0 }}>
            <Title
                level={4}
                style={{ color: "#ffffff", marginBottom: subtitle ? 4 : 12 }}
            >
                {title}
            </Title>
            {subtitle && (
                <Text
                    className="collab-navy-muted"
                    style={{ display: "block", marginBottom: 12, fontSize: 13 }}
                >
                    {subtitle}
                </Text>
            )}
            {items.length === 0 ? (
                <Card className="collab-navy-card">
                    <Empty className="collab-navy-empty" description={emptyText} />
                </Card>
            ) : (
                <List
                    dataSource={items}
                    renderItem={(thread) => {
                        const key = getDiscussionThreadKey(thread.courseId, thread.questionId);
                        const isExpanded = expandedKey === key;
                        const answersVisible = showAnswersFor === key;
                        const hasUnread = isParticipating && (thread.unreadCount || 0) > 0;
                        const options = getThreadOptions(thread);

                        return (
                            <List.Item style={{ padding: 0, marginBottom: 12 }}>
                                <Card
                                    className="collab-navy-card"
                                    style={{
                                        width: "100%",
                                        borderColor: hasUnread ? "#1677ff" : undefined
                                    }}
                                    styles={{ body: { padding: "16px 20px" } }}
                                >
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => handleToggleThread(thread, isParticipating)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                handleToggleThread(thread, isParticipating);
                                            }
                                        }}
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            gap: 16,
                                            cursor: "pointer"
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 16,
                                                flex: 1,
                                                minWidth: 0
                                            }}
                                        >
                                            {isParticipating && (
                                                <Badge
                                                    count={hasUnread ? thread.unreadCount : 0}
                                                    overflowCount={99}
                                                >
                                                    <CommentOutlined
                                                        style={{
                                                            fontSize: 28,
                                                            color: hasUnread
                                                                ? "#69b1ff"
                                                                : "rgba(255,255,255,0.5)"
                                                        }}
                                                    />
                                                </Badge>
                                            )}

                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <Space wrap size={[8, 4]} style={{ marginBottom: 6 }}>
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
                                        </div>

                                        <Button
                                            type="default"
                                            size="small"
                                            className="collab-navy-ghost-btn"
                                            aria-expanded={isExpanded}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleToggleThread(thread, isParticipating);
                                            }}
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 6,
                                                padding: "4px 10px",
                                                height: "auto",
                                                borderRadius: 8,
                                                background: isExpanded
                                                    ? "rgba(105, 177, 255, 0.16)"
                                                    : "rgba(255, 255, 255, 0.06)",
                                                borderColor: isExpanded
                                                    ? "rgba(105, 177, 255, 0.45)"
                                                    : "rgba(255, 255, 255, 0.16)",
                                                color: "#ffffff",
                                                flexShrink: 0
                                            }}
                                        >
                                            <span style={{ fontSize: 12.5, fontWeight: 500 }}>
                                                {isBg
                                                    ? `${thread.totalComments} коментара`
                                                    : `${thread.totalComments} comments`}
                                            </span>
                                            {isExpanded ? (
                                                <UpOutlined
                                                    style={{
                                                        fontSize: 11,
                                                        color: "rgba(255,255,255,0.8)"
                                                    }}
                                                />
                                            ) : (
                                                <DownOutlined
                                                    style={{
                                                        fontSize: 11,
                                                        color: "rgba(255,255,255,0.8)"
                                                    }}
                                                />
                                            )}
                                        </Button>
                                    </div>

                                    {isExpanded && (
                                        <div style={{ marginTop: 12 }}>
                                            {options.length > 0 && (
                                                <div style={{ marginBottom: 12 }}>
                                                    <Button
                                                        type="link"
                                                        size="small"
                                                        aria-expanded={answersVisible}
                                                        onClick={() =>
                                                            setShowAnswersFor((prev) =>
                                                                prev === key ? null : key
                                                            )
                                                        }
                                                        style={{
                                                            padding: 0,
                                                            height: "auto",
                                                            color: "#91caff",
                                                            display: "inline-flex",
                                                            alignItems: "center",
                                                            gap: 6,
                                                            fontSize: 13
                                                        }}
                                                    >
                                                        <span>
                                                            {answersVisible
                                                                ? isBg
                                                                    ? "Скрий отговорите и обясненията"
                                                                    : "Hide answers & explanations"
                                                                : isBg
                                                                    ? "Покажи отговорите и обясненията"
                                                                    : "Show answers & explanations"}
                                                        </span>
                                                        {answersVisible ? (
                                                            <UpOutlined style={{ fontSize: 10 }} />
                                                        ) : (
                                                            <DownOutlined style={{ fontSize: 10 }} />
                                                        )}
                                                    </Button>

                                                    {answersVisible && (
                                                        <div
                                                            style={{
                                                                marginTop: 8,
                                                                padding: 14,
                                                                borderRadius: 10,
                                                                background:
                                                                    "var(--collab-navy-surface, #092b4d)",
                                                                border:
                                                                    "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))"
                                                            }}
                                                        >
                                                            <Space
                                                                direction="vertical"
                                                                size={8}
                                                                style={{ width: "100%" }}
                                                            >
                                                                {options.map((opt) => (
                                                                    <div
                                                                        key={`${key}-opt-${opt.id}`}
                                                                        style={{
                                                                            padding: "10px 12px",
                                                                            borderRadius: 8,
                                                                            background: opt.isCorrect
                                                                                ? "rgba(82, 196, 26, 0.14)"
                                                                                : "rgba(0, 21, 41, 0.55)",
                                                                            border: opt.isCorrect
                                                                                ? "1px solid rgba(82, 196, 26, 0.55)"
                                                                                : "1px solid rgba(255, 255, 255, 0.1)"
                                                                        }}
                                                                    >
                                                                        <Space
                                                                            style={{
                                                                                width: "100%",
                                                                                justifyContent:
                                                                                    "space-between"
                                                                            }}
                                                                        >
                                                                            <Text
                                                                                style={{
                                                                                    color: "#ffffff",
                                                                                    fontSize: 13
                                                                                }}
                                                                            >
                                                                                <strong
                                                                                    style={{
                                                                                        color: "#91caff",
                                                                                        marginRight: 8
                                                                                    }}
                                                                                >
                                                                                    {opt.label}.
                                                                                </strong>
                                                                                {opt.text}
                                                                            </Text>
                                                                            {opt.isCorrect && (
                                                                                <Tag
                                                                                    color="success"
                                                                                    icon={<CheckCircleFilled />}
                                                                                    style={{ margin: 0 }}
                                                                                >
                                                                                    {isBg
                                                                                        ? "Верен"
                                                                                        : "Correct"}
                                                                                </Tag>
                                                                            )}
                                                                        </Space>

                                                                        {opt.explanation && (
                                                                            <Text
                                                                                style={{
                                                                                    display: "block",
                                                                                    marginTop: 6,
                                                                                    color: "rgba(255,255,255,0.85)",
                                                                                    fontSize: 12.5,
                                                                                    whiteSpace: "pre-wrap"
                                                                                }}
                                                                            >
                                                                                <strong
                                                                                    style={{ color: "#91caff" }}
                                                                                >
                                                                                    {isBg
                                                                                        ? "Обяснение: "
                                                                                        : "Explanation: "}
                                                                                </strong>
                                                                                {opt.explanation}
                                                                            </Text>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </Space>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            <QuestionDiscussion
                                                courseId={thread.courseId}
                                                questionId={thread.questionId}
                                            />
                                        </div>
                                    )}
                                </Card>
                            </List.Item>
                        );
                    }}
                />
            )}
        </section>
    );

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
                {error && (
                    <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
                )}

                {loading ? (
                    <div style={{ textAlign: "center", padding: "48px 0" }}>
                        <Spin size="large" />
                    </div>
                ) : (
                    <>
                        {renderSection(
                            isBg ? "Дискусии в които участвате" : "Participating",
                            threads,
                            true,
                            isBg
                                ? "Все още не сте участвали в нито една дискусия."
                                : "You haven't participated in any discussions yet.",
                            isBg
                                ? "(от всички курсове)"
                                : "(from all courses)"
                        )}
                        {renderSection(
                            isBg
                                ? "Дискусии във вашите съвместни курсове"
                                : "Collaborative Course Discussions",
                            courseDiscussions,
                            false,
                            isBg
                                ? "Няма други дискусии във вашите курсове."
                                : "No other commented discussions in your courses.",
                            isBg
                                ? "(тези в които вече участвате, са показани по-горе)"
                                : "(threads you're already participating in appear above.)"
                        )}
                    </>
                )}
            </div>
        </div>
    );
}