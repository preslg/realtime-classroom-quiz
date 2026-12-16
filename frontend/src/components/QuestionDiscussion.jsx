import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Empty, Input, Space, Spin, Tag, Typography, message } from "antd";
import {
    CloseOutlined,
    DeleteOutlined,
    DownOutlined,
    MessageOutlined,
    RollbackOutlined,
    SendOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Text } = Typography;
const { TextArea } = Input;
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const INITIAL_REPLIES_SHOWN = 2;
const REPLIES_BATCH_SIZE = 3;

const DISCUSSION_BUTTON_STYLES = `
.collab-navy-primary-btn.ant-btn-primary,
.collab-navy-primary-btn.ant-btn-primary:hover,
.collab-navy-primary-btn.ant-btn-primary:focus-visible {
    background-color: var(--collab-navy-accent, #1677ff) !important;
    border-color: var(--collab-navy-accent, #1677ff) !important;
    color: #ffffff !important;
}

.collab-navy-primary-btn.ant-btn-primary:hover {
    filter: brightness(1.08);
}

.collab-navy-primary-btn.ant-btn-primary:disabled,
.collab-navy-primary-btn.ant-btn-primary.ant-btn-disabled {
    background-color: var(--collab-navy-surface, #092b4d) !important;
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: rgba(255, 255, 255, 0.45) !important;
}
`;

export default function QuestionDiscussion({
    courseId,
    questionId,
    channel = "public",
    canModerate = false
}) {
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const { userId } = useUserProfile();

    const normalizedChannel = channel === "coauthors" ? "coauthors" : "public";
    const isCoAuthorChannel = normalizedChannel === "coauthors";

    const [comments, setComments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [body, setBody] = useState("");
    const [replyTarget, setReplyTarget] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    // Map of parentCommentId -> number of replies currently visible
    const [visibleReplyCounts, setVisibleReplyCounts] = useState({});

    const loadComments = useCallback(async () => {
        if (!courseId || !questionId) {
            setLoading(false);
            return;
        }

        const params = new URLSearchParams({ channel: normalizedChannel });
        if (isCoAuthorChannel && userId) {
            params.set("userId", String(userId));
        }

        const url = `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/comments?${params.toString()}`;

        setLoading(true);
        try {
            const res = await fetch(url);
            const data = await res.json();
            if (res.ok) {
                setComments(Array.isArray(data.comments) ? data.comments : []);
            } else {
                setComments([]);
            }
        } finally {
            setLoading(false);
        }
    }, [courseId, questionId, normalizedChannel, isCoAuthorChannel, userId]);

    useEffect(() => {
        loadComments();
        setReplyTarget(null);
        setVisibleReplyCounts({});
    }, [loadComments]);

    const { rootComments, childrenByParentId, commentById } = useMemo(() => {
        const roots = [];
        const childMap = new Map();
        const byId = new Map();

        for (const c of comments) {
            byId.set(String(c._id), c);
            const parentKey = c.parentCommentId ? String(c.parentCommentId) : null;
            if (!parentKey) {
                roots.push(c);
            } else {
                const existing = childMap.get(parentKey) || [];
                existing.push(c);
                childMap.set(parentKey, existing);
            }
        }

        return {
            rootComments: roots,
            childrenByParentId: childMap,
            commentById: byId
        };
    }, [comments]);

    const handlePost = async () => {
        if (!userId || !body.trim()) return;
        setSubmitting(true);
        const parentId = replyTarget?._id ? String(replyTarget._id) : null;
        const url = `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/comments`;
        const payload = {
            userId,
            body: body.trim(),
            parentCommentId: parentId,
            channel: normalizedChannel
        };

        try {
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to post");

            setComments((prev) => [...prev, data.comment]);

            if (parentId) {
                setVisibleReplyCounts((prev) => {
                    const currentTotal = (childrenByParentId.get(parentId)?.length || 0) + 1;
                    const currentShown = prev[parentId] ?? INITIAL_REPLIES_SHOWN;
                    return {
                        ...prev,
                        [parentId]: Math.max(currentShown, currentTotal)
                    };
                });
            }

            setBody("");
            setReplyTarget(null);
        } catch (err) {
            message.error(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (commentId) => {
        if (!userId) return;
        const url = `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/comments/${encodeURIComponent(commentId)}`;
        const payload = { userId };

        try {
            const res = await fetch(url, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (res.ok) {
                setComments((prev) => {
                    if (data?.softDeleted && data?.comment) {
                        return prev.map((c) =>
                            String(c._id) === String(commentId) ? data.comment : c
                        );
                    }
                    return prev.filter((c) => String(c._id) !== String(commentId));
                });
                if (replyTarget && String(replyTarget._id) === String(commentId)) {
                    setReplyTarget(null);
                }
            }
        } catch {
            message.error(isBg ? "Неуспешно изтриване." : "Could not delete comment.");
        }
    };

    const handleLoadMoreReplies = (parentId) => {
        const key = String(parentId);
        const total = childrenByParentId.get(key)?.length || 0;
        setVisibleReplyCounts((prev) => {
            const current = prev[key] ?? INITIAL_REPLIES_SHOWN;
            return {
                ...prev,
                [key]: Math.min(total, current + REPLIES_BATCH_SIZE)
            };
        });
    };

    const activeCommentCount = useMemo(
        () => comments.filter((c) => !c.deletedAt).length,
        [comments]
    );

    const renderCommentNode = (comment, depth = 0) => {
        const commentKey = String(comment._id);
        const isDeleted = Boolean(comment.deletedAt);
        const replies = childrenByParentId.get(commentKey) || [];
        const shownCount = visibleReplyCounts[commentKey] ?? INITIAL_REPLIES_SHOWN;
        const visibleReplies = replies.slice(0, shownCount);
        const remainingCount = Math.max(0, replies.length - visibleReplies.length);

        const parentComment = comment.parentCommentId
            ? commentById.get(String(comment.parentCommentId))
            : null;

        const canDelete =
            !isDeleted && (canModerate || (userId && String(comment.authorId) === String(userId)));

        const indentPx = depth === 0 ? 0 : depth === 1 ? 14 : 10;

        return (
            <div
                key={commentKey}
                style={{
                    marginLeft: indentPx,
                    paddingLeft: depth > 0 ? 10 : 0,
                    borderLeft:
                        depth > 0
                            ? "2px solid rgba(22, 119, 255, 0.45)"
                            : "none"
                }}
            >
                <div
                    style={{
                        padding: "10px 12px",
                        borderRadius: 8,
                        background: isDeleted
                            ? "rgba(9, 43, 77, 0.45)"
                            : "var(--collab-navy-surface, #092b4d)",
                        border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))"
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            marginBottom: 4
                        }}
                    >
                        <Space size={6} wrap>
                            <Text
                                strong={!isDeleted}
                                className={isDeleted ? "collab-navy-muted" : undefined}
                                style={{
                                    color: isDeleted ? undefined : "#ffffff",
                                    fontSize: 13
                                }}
                            >
                                {comment.authorName}
                            </Text>

                            {comment.isQuestionAuthor && (
                                <Tag className="collab-navy-tag-blue" style={{ margin: 0, fontSize: 11 }}>
                                    автор на въпроса
                                </Tag>
                            )}

                            {depth >= 2 && parentComment && (
                                <Text className="collab-navy-muted" style={{ fontSize: 11 }}>
                                    {isBg
                                        ? `в отговор на ${parentComment.authorName}`
                                        : `replying to ${parentComment.authorName}`}
                                </Text>
                            )}
                        </Space>

                        <Space size={4}>
                            {!isDeleted && userId && (
                                <Button
                                    type="text"
                                    size="small"
                                    className="collab-navy-ghost-btn"
                                    icon={<RollbackOutlined />}
                                    onClick={() => setReplyTarget(comment)}
                                    style={{ paddingInline: 6, fontSize: 12 }}
                                >
                                    {isBg ? "Отговор" : "Reply"}
                                </Button>
                            )}

                            {canDelete && (
                                <Button
                                    type="text"
                                    size="small"
                                    className="collab-navy-danger-btn"
                                    icon={<DeleteOutlined />}
                                    onClick={() => handleDelete(comment._id)}
                                />
                            )}
                        </Space>
                    </div>

                    {isDeleted ? (
                        <Text italic className="collab-navy-muted" style={{ fontSize: 12 }}>
                            {isBg
                                ? "Коментарът е изтрит."
                                : "This comment was deleted."}
                        </Text>
                    ) : (
                        <Text
                            style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                whiteSpace: "pre-wrap",
                                fontSize: 13
                            }}
                        >
                            {comment.body}
                        </Text>
                    )}
                </div>

                {visibleReplies.length > 0 && (
                    <Space
                        direction="vertical"
                        style={{ width: "100%", marginTop: 8 }}
                        size="small"
                    >
                        {visibleReplies.map((child) => renderCommentNode(child, depth + 1))}
                    </Space>
                )}

                {remainingCount > 0 && (
                    <div style={{ marginTop: 6, marginLeft: depth === 0 ? 14 : 10 }}>
                        <Button
                            type="text"
                            size="small"
                            className="collab-navy-ghost-btn"
                            icon={<DownOutlined style={{ fontSize: 11 }} />}
                            onClick={() => handleLoadMoreReplies(comment._id)}
                            style={{ paddingInline: 6, fontSize: 12 }}
                        >
                            {isBg
                                ? `Зареди още отговори (${remainingCount})`
                                : `Load more replies (${remainingCount})`}
                        </Button>
                    </div>
                )}
            </div>
        );
    };

    const headerTitle = isCoAuthorChannel
        ? isBg
            ? "Дискусия само за съавтори"
            : "Co-authors Discussion"
        : isBg
            ? "Дискусия по въпроса"
            : "Question Discussion";

    const emptyDescription = isCoAuthorChannel
        ? isBg
            ? "Все още няма бележки между съавторите за този въпрос."
            : "No co-author notes yet for this question."
        : isBg
            ? "Все още няма коментари. Задайте въпрос или споделете бележка!"
            : "No comments yet. Ask a question or share a study note!";

    const defaultPlaceholder = isCoAuthorChannel
        ? isBg
            ? "Напишете бележка до съавторите за въпроса..."
            : "Write a note for course co-authors about this question..."
        : isBg
            ? "Напишете въпрос, обяснение или бележка..."
            : "Write a question, explanation, or study note...";

    return (
        <div
            style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 10,
                background: "var(--collab-navy-bg, #001529)",
                border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))"
            }}
        >
            <style>{DISCUSSION_BUTTON_STYLES}</style>

            <Space align="center" style={{ marginBottom: 12 }}>
                <MessageOutlined style={{ color: "var(--collab-navy-text-light, #91caff)" }} />
                <Text strong style={{ color: "#ffffff" }}>
                    {headerTitle}
                </Text>
                <Tag className="collab-navy-tag" style={{ margin: 0 }}>
                    {activeCommentCount}
                </Tag>
            </Space>

            {loading ? (
                <div style={{ padding: 20, textAlign: "center" }}>
                    <Spin size="small" />
                </div>
            ) : rootComments.length === 0 ? (
                <Empty
                    className="collab-navy-empty"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={emptyDescription}
                    style={{ margin: "12px 0" }}
                />
            ) : (
                <Space direction="vertical" style={{ width: "100%", marginBottom: 14 }} size="middle">
                    {rootComments.map((root) => renderCommentNode(root, 0))}
                </Space>
            )}

            {replyTarget && userId && (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px",
                        marginBottom: 8,
                        borderRadius: 6,
                        background: "rgba(22, 119, 255, 0.16)",
                        border: "1px solid rgba(22, 119, 255, 0.45)"
                    }}
                >
                    <Text style={{ color: "var(--collab-navy-text-light, #91caff)", fontSize: 12 }}>
                        {isBg
                            ? `Отговор на ${replyTarget.authorName}`
                            : `Replying to ${replyTarget.authorName}`}
                    </Text>
                    <Button
                        type="text"
                        size="small"
                        className="collab-navy-ghost-btn"
                        icon={<CloseOutlined style={{ fontSize: 11 }} />}
                        onClick={() => setReplyTarget(null)}
                        style={{ paddingInline: 4 }}
                    />
                </div>
            )}

            {!userId ? (
                <div
                    style={{
                        padding: "10px 12px",
                        borderRadius: 8,
                        background: "rgba(9, 43, 77, 0.55)",
                        border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))"
                    }}
                >
                    <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                        {isBg
                            ? "Влезте в профила си, за да публикувате коментари или отговори."
                            : "Sign in to your profile to post comments or replies."}
                    </Text>
                </div>
            ) : (
                <>
                    <TextArea
                        rows={2}
                        maxLength={1000}
                        className="collab-navy-input"
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        placeholder={
                            replyTarget
                                ? isBg
                                    ? `Напишете отговор до ${replyTarget.authorName}...`
                                    : `Write a reply to ${replyTarget.authorName}...`
                                : defaultPlaceholder
                        }
                    />

                    <div
                        style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            alignItems: "center",
                            marginTop: 8
                        }}
                    >
                        <Button
                            type="primary"
                            size="small"
                            className="collab-navy-primary-btn"
                            icon={<SendOutlined />}
                            loading={submitting}
                            disabled={!body.trim()}
                            onClick={handlePost}
                            style={{ color: "#ffffff" }}
                        >
                            {replyTarget
                                ? isBg
                                    ? "Изпрати отговор"
                                    : "Reply"
                                : isBg
                                    ? "Публикувай"
                                    : "Post"}
                        </Button>
                    </div>
                </>
            )}
        </div>
    );
}