import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Empty, Input, Space, Spin, Tag, Typography, message } from "antd";
import {
    ArrowLeftOutlined,
    CloseOutlined,
    DeleteOutlined,
    RightOutlined,
    RollbackOutlined,
    SendOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const { Text } = Typography;
const { TextArea } = Input;
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const CLIMB_MS = 700;
const EXPAND_MS = 220;
const TOTAL_FOCUS_MS = CLIMB_MS + EXPAND_MS;

const DISCUSSION_STYLES = `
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

@keyframes discussionPanelRollIn {
    0% {
        opacity: 0;
        transform: translateY(-6px) scaleY(0.97);
        transform-origin: top center;
    }
    100% {
        opacity: 1;
        transform: translateY(0) scaleY(1);
        transform-origin: top center;
    }
}

@keyframes commentGradualRoll {
    0% {
        opacity: 0;
        transform: translateY(8px);
    }
    100% {
        opacity: 1;
        transform: translateY(0);
    }
}

/* Ease-in-out climb from exact original position until reaching the top */
@keyframes climbUpEaseInOut {
    0% {
        transform: translate(var(--climb-start-x, 0px), var(--climb-start-y, 90px)) scale(0.92);
        transform-origin: top left;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
    }
    50% {
        box-shadow: 0 10px 22px rgba(0, 0, 0, 0.28);
    }
    100% {
        transform: translate(0px, 0px) scale(0.92);
        transform-origin: top left;
        box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22);
    }
}

/* Smooth ease-out expansion into the larger top card after arriving at the top */
@keyframes expandAtTopEaseOut {
    0% {
        transform: translate(0px, 0px) scale(0.92);
        transform-origin: top left;
        padding: 10px 12px;
        border-radius: 8px;
        background-color: var(--collab-navy-surface, #092b4d);
        border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16));
        box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22);
    }
    100% {
        transform: translate(0px, 0px) scale(1);
        transform-origin: top left;
        padding: 14px 16px;
        border-radius: 12px;
        background-color: rgba(22, 119, 255, 0.18);
        border-color: rgba(22, 119, 255, 0.75);
        box-shadow: 0 6px 20px rgba(22, 119, 255, 0.22);
    }
}

@keyframes stepBackSettleEaseOut {
    0% {
        opacity: 0.75;
        transform: translateY(6px);
    }
    100% {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes repliesRevealAfterExpand {
    0%, 78% {
        opacity: 0;
        transform: translateY(8px);
    }
    100% {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes backBtnHighlightPulse {
    0% {
        transform: scale(1);
        border-color: rgba(145, 202, 255, 0.95);
        box-shadow: 0 0 0 0 rgba(22, 119, 255, 0.75);
        background-color: rgba(22, 119, 255, 0.28);
    }
    35% {
        transform: scale(1.06);
        border-color: #69b1ff;
        box-shadow: 0 0 0 7px rgba(22, 119, 255, 0);
        background-color: rgba(22, 119, 255, 0.34);
    }
    70% {
        transform: scale(0.98);
        border-color: rgba(22, 119, 255, 0.8);
        box-shadow: 0 0 0 3px rgba(22, 119, 255, 0.35);
    }
    100% {
        transform: scale(1);
        box-shadow: 0 0 0 0 rgba(22, 119, 255, 0);
    }
}

.discussion-panel-roll {
    animation: discussionPanelRollIn 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.comment-gradual-roll {
    animation: commentGradualRoll 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.comment-climb-small-then-expand {
    position: relative;
    z-index: 2;
    will-change: transform, box-shadow;
    animation:
        climbUpEaseInOut ${CLIMB_MS}ms cubic-bezier(0.45, 0, 0.55, 1) forwards,
        expandAtTopEaseOut ${EXPAND_MS}ms cubic-bezier(0.16, 1, 0.3, 1) ${CLIMB_MS}ms forwards;
}

.comment-step-back-settle {
    animation: stepBackSettleEaseOut 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.thread-replies-reveal {
    animation: repliesRevealAfterExpand ${TOTAL_FOCUS_MS + 80}ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.back-btn-attention {
    animation: backBtnHighlightPulse 650ms cubic-bezier(0.16, 1, 0.3, 1) 100ms both;
}
`;

function countDescendants(commentId, childrenByParentId) {
    const direct = childrenByParentId.get(String(commentId)) || [];
    let total = direct.length;
    for (const child of direct) {
        total += countDescendants(String(child._id), childrenByParentId);
    }
    return total;
}

function appendUniqueComment(prev, incoming) {
    if (!incoming?._id) return prev;
    const id = String(incoming._id);
    if (prev.some((c) => String(c._id) === id)) {
        return prev.map((c) => (String(c._id) === id ? incoming : c));
    }
    return [...prev, incoming];
}

export default function QuestionDiscussion({
    courseId,
    questionId,
    canModerate = false
}) {
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const { userId } = useUserProfile();

    const [openNonce, setOpenNonce] = useState(1);
    const [comments, setComments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [hasFetched, setHasFetched] = useState(false);
    const [body, setBody] = useState("");
    const [replyTarget, setReplyTarget] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [threadStack, setThreadStack] = useState([]);
    const [climbOffset, setClimbOffset] = useState({ x: 0, y: 0 });
    const [transitionNonce, setTransitionNonce] = useState(0);
    const [highlightBackNonce, setHighlightBackNonce] = useState(0);
    const [isSteppingBack, setIsSteppingBack] = useState(false);

    const containerRef = useRef(null);
    const cardRefs = useRef(new Map());
    const composerRef = useRef(null);

    const setCardRef = useCallback((id, el) => {
        if (!id) return;
        if (el) {
            cardRefs.current.set(String(id), el);
        } else {
            cardRefs.current.delete(String(id));
        }
    }, []);

    const resetDiscussionState = useCallback(() => {
        setComments([]);
        setReplyTarget(null);
        setThreadStack([]);
        setClimbOffset({ x: 0, y: 0 });
        setIsSteppingBack(false);
    }, []);

    const loadComments = useCallback(async () => {
        if (!courseId || !questionId) {
            setLoading(false);
            return;
        }

        const url = `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/comments`;

        setLoading(true);
        try {
            const res = await fetch(url);
            const data = await res.json();
            if (res.ok) {
                setComments(Array.isArray(data.comments) ? data.comments : []);
                setHasFetched(true);
            }
        } finally {
            setLoading(false);
        }
    }, [courseId, questionId]);

    useEffect(() => {
        setHasFetched(false);
        setOpenNonce((n) => n + 1);
        resetDiscussionState();
    }, [courseId, questionId, resetDiscussionState]);

    useEffect(() => {
        if (!hasFetched && !loading) {
            loadComments();
        }
    }, [hasFetched, loading, loadComments]);

    useEffect(() => {
        if (!socket || !courseId || !questionId) return;

        const targetCourseId = String(courseId).trim();
        const targetQuestionId = String(questionId).trim();

        const handleCommentsCleared = (payload = {}) => {
            const payloadCourseId = payload?.courseId ? String(payload.courseId).trim() : "";
            const payloadQuestionId = payload?.questionId ? String(payload.questionId).trim() : "";

            if (payloadCourseId && payloadCourseId !== targetCourseId) return;
            if (payloadQuestionId && payloadQuestionId !== targetQuestionId) return;

            resetDiscussionState();
        };

        const handleCourseCommentsCleared = (payload = {}) => {
            const payloadCourseId = payload?.courseId ? String(payload.courseId).trim() : "";
            if (payloadCourseId && payloadCourseId !== targetCourseId) return;

            resetDiscussionState();
        };

        socket.on("question:commentsCleared", handleCommentsCleared);
        socket.on("course:commentsCleared", handleCourseCommentsCleared);

        return () => {
            socket.off("question:commentsCleared", handleCommentsCleared);
            socket.off("course:commentsCleared", handleCourseCommentsCleared);
        };
    }, [courseId, questionId, resetDiscussionState]);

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

    const activeStack = useMemo(
        () => threadStack.filter((id) => commentById.has(String(id))),
        [threadStack, commentById]
    );

    const focusedCommentId = activeStack.length > 0 ? activeStack[activeStack.length - 1] : null;
    const focusedComment = focusedCommentId ? commentById.get(String(focusedCommentId)) : null;

    const handleEnterThread = (commentId) => {
        const key = String(commentId);
        if (!commentById.has(key)) return;

        const cardEl = cardRefs.current.get(key);
        const containerEl = containerRef.current;
        let offsetX = 0;
        let offsetY = 96;

        if (cardEl && containerEl) {
            const cardRect = cardEl.getBoundingClientRect();
            const containerRect = containerEl.getBoundingClientRect();
            const rawX = cardRect.left - (containerRect.left + 14);
            const rawY = cardRect.top - (containerRect.top + 52);
            offsetX = Math.max(-120, Math.min(120, Math.round(rawX)));
            offsetY = Math.max(36, Math.min(280, Math.round(rawY)));
        }

        setIsSteppingBack(false);
        setClimbOffset({ x: offsetX, y: offsetY });
        setThreadStack((prev) => [...prev, key]);
        setTransitionNonce((n) => n + 1);
        setHighlightBackNonce((n) => n + 1);
        setReplyTarget(null);
    };

    const handleStepBack = () => {
        setIsSteppingBack(true);
        setClimbOffset({ x: 0, y: 0 });
        setThreadStack((prev) => prev.slice(0, -1));
        setTransitionNonce((n) => n + 1);
        setReplyTarget(null);
    };

    const handleStartReply = useCallback((comment) => {
        setReplyTarget(comment);
        requestAnimationFrame(() => {
            const el = composerRef.current;
            if (!el) return;
            el.scrollIntoView({ behavior: "smooth", block: "nearest" });
            const textarea = el.querySelector("textarea");
            textarea?.focus({ preventScroll: true });
        });
    }, []);

    const handlePost = async () => {
        if (!userId || !body.trim() || submitting) return;
        setSubmitting(true);

        const parentId = replyTarget?._id
            ? String(replyTarget._id)
            : focusedCommentId
                ? String(focusedCommentId)
                : null;

        const url = `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/questions/${encodeURIComponent(questionId)}/comments`;
        const payload = {
            userId,
            body: body.trim(),
            parentCommentId: parentId
        };

        try {
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to post");

            if (data.comment) {
                setComments((prev) => appendUniqueComment(prev, data.comment));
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
                setThreadStack((prev) => prev.filter((id) => String(id) !== String(commentId)));
            }
        } catch {
            message.error(isBg ? "Неуспешно изтриване." : "Could not delete comment.");
        }
    };

    const renderCommentCard = (
        comment,
        { isFocusedStart = false, showContinueButton = false, rollDelayMs = 0 } = {}
    ) => {
        const commentKey = String(comment._id);
        const isDeleted = Boolean(comment.deletedAt);
        const totalDescendants = countDescendants(commentKey, childrenByParentId);

        const canDelete =
            !isDeleted && (canModerate || (userId && String(comment.authorId) === String(userId)));

        const shouldClimb = isFocusedStart && !isSteppingBack;

        const cardClassName = shouldClimb
            ? "comment-climb-small-then-expand"
            : isSteppingBack
                ? "comment-step-back-settle"
                : rollDelayMs > 0
                    ? "comment-gradual-roll"
                    : undefined;

        const cardStyle = {
            padding: "10px 12px",
            borderRadius: 8,
            background: isDeleted
                ? "rgba(9, 43, 77, 0.45)"
                : "var(--collab-navy-surface, #092b4d)",
            border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
            ...(shouldClimb
                ? {
                    "--climb-start-x": `${climbOffset.x}px`,
                    "--climb-start-y": `${climbOffset.y}px`
                }
                : {}),
            ...(!isFocusedStart && rollDelayMs > 0
                ? { animationDelay: `${rollDelayMs}ms` }
                : {})
        };

        return (
            <div
                key={isFocusedStart ? `${commentKey}-top-${transitionNonce}` : `${commentKey}-${openNonce}`}
                ref={(el) => setCardRef(commentKey, el)}
                className={cardClassName}
                style={cardStyle}
            >
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 8,
                        marginBottom: 6,
                        flexWrap: "wrap"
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
                    </Space>

                    <Space size={4} wrap>
                        {!isDeleted && userId && (
                            <Button
                                type="text"
                                size="small"
                                className="collab-navy-ghost-btn"
                                icon={<RollbackOutlined />}
                                onClick={() => handleStartReply(comment)}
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
                        {isBg ? "Коментарът е изтрит." : "This comment was deleted."}
                    </Text>
                ) : (
                    <Text
                        style={{
                            color: "rgba(255, 255, 255, 0.92)",
                            whiteSpace: "pre-wrap",
                            fontSize: 13,
                            display: "block",
                            overflowWrap: "anywhere"
                        }}
                    >
                        {comment.body}
                    </Text>
                )}

                {showContinueButton && totalDescendants > 0 && (
                    <div style={{ marginTop: 8 }}>
                        <Button
                            size="small"
                            type="link"
                            onClick={() => handleEnterThread(comment._id)}
                            style={{
                                padding: 0,
                                height: "auto",
                                fontSize: 12,
                                color: "var(--collab-navy-text-light, #91caff)"
                            }}
                        >
                            <Space size={4}>
                                <span>
                                    {isBg
                                        ? `Покажи още (${totalDescendants})`
                                        : `Show more (${totalDescendants})`}
                                </span>
                                <RightOutlined style={{ fontSize: 10 }} />
                            </Space>
                        </Button>
                    </div>
                )}
            </div>
        );
    };

    const renderBranchList = (parentId, listTitleKey, animateReveal = false, baseDelayMs = 50) => {
        const key = String(parentId);
        // Only one level of direct replies shown by default; deeper subthreads require drilling in
        const directReplies = childrenByParentId.get(key) || [];
        if (directReplies.length === 0) return null;

        return (
            <div
                key={listTitleKey}
                className={animateReveal ? "thread-replies-reveal" : undefined}
                style={{
                    marginTop: 8,
                    paddingLeft: 10,
                    borderLeft: "2px solid rgba(22, 119, 255, 0.45)"
                }}
            >
                <Space direction="vertical" style={{ width: "100%" }} size="small">
                    {directReplies.map((reply, idx) => {
                        const hasDeeperReplies =
                            (childrenByParentId.get(String(reply._id)) || []).length > 0;
                        return renderCommentCard(reply, {
                            showContinueButton: hasDeeperReplies,
                            rollDelayMs: animateReveal ? 0 : baseDelayMs + idx * 35
                        });
                    })}
                </Space>
            </div>
        );
    };

    return (
        <div
            key={`panel-${openNonce}`}
            ref={containerRef}
            className="discussion-panel-roll"
            style={{
                marginTop: 12,
                padding: 14,
                borderRadius: 10,
                background: "var(--collab-navy-bg, #001529)",
                border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))"
            }}
        >
            <style>{DISCUSSION_STYLES}</style>

            {focusedComment && (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "flex-start",
                        marginBottom: 12
                    }}
                >
                    <Button
                        key={`back-btn-${highlightBackNonce}`}
                        size="small"
                        className="collab-navy-action-btn back-btn-attention"
                        icon={<ArrowLeftOutlined />}
                        onClick={handleStepBack}
                    >
                        {isBg ? "Назад" : "Back"}
                    </Button>
                </div>
            )}

            {loading ? (
                <div style={{ padding: 20, textAlign: "center" }}>
                    <Spin size="small" />
                </div>
            ) : focusedComment ? (
                <div style={{ marginBottom: 14 }}>
                    {renderCommentCard(focusedComment, {
                        isFocusedStart: true,
                        showContinueButton: false
                    })}
                    {renderBranchList(
                        focusedComment._id,
                        `focused-${focusedComment._id}-${transitionNonce}`,
                        !isSteppingBack
                    )}
                </div>
            ) : rootComments.length === 0 ? (
                <Empty
                    className="collab-navy-empty"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                        isBg
                            ? "Все още няма коментари. Започнете дискусия!"
                            : "No comments yet. Start a discussion!"
                    }
                    style={{ margin: "12px 0" }}
                />
            ) : (
                <Space direction="vertical" style={{ width: "100%", marginBottom: 14 }} size="middle">
                    {rootComments.map((root, idx) => {
                        const rootDelay = Math.min(idx * 50, 200);
                        return (
                            <div key={`${String(root._id)}-${openNonce}`}>
                                {renderCommentCard(root, {
                                    showContinueButton: false,
                                    rollDelayMs: rootDelay
                                })}
                                {renderBranchList(
                                    root._id,
                                    `root-${root._id}-${openNonce}`,
                                    false,
                                    rootDelay + 35
                                )}
                            </div>
                        );
                    })}
                </Space>
            )}

            <div ref={composerRef} style={{ scrollMarginTop: 16 }}>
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
                                ? "Влезте в профила си, за да участвате в дискусиите."
                                : "Sign in to your profile to post in Discussions."}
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
                                    : focusedComment
                                        ? isBg
                                            ? "Добавете отговор към тази нишка..."
                                            : "Add a reply in this thread..."
                                        : isBg
                                            ? "Напишете въпрос или бележка..."
                                            : "Write a question or note..."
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
                                {replyTarget || focusedComment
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
        </div>
    );
}