import React, { useEffect, useMemo, useState } from "react";
import {
    Button,
    Card,
    Collapse,
    Empty,
    List,
    Popconfirm,
    Space,
    Tag,
    Typography
} from "antd";
import {
    AuditOutlined,
    CheckCircleFilled,
    CloseOutlined,
    DeleteOutlined,
    EditOutlined,
    MessageOutlined,
    PlusOutlined,
    TeamOutlined,
    UserAddOutlined
} from "@ant-design/icons";
import QuestionDiscussion from "../QuestionDiscussion";

const { Text } = Typography;

function useIsMobile(breakpoint = 576) {
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== "undefined"
            ? window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches
            : false
    );

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
        const onChange = () => setIsMobile(mq.matches);
        onChange();
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, [breakpoint]);

    return isMobile;
}

function normalizeId(val) {
    return val != null ? String(val).trim() : "";
}

function getTopicParticipantIds(topic) {
    const ids = new Set();

    const topicCreator = normalizeId(topic?.createdBy);
    if (topicCreator) ids.add(topicCreator);

    const questions = Array.isArray(topic?.questions) ? topic.questions : [];
    for (const q of questions) {
        const creator = normalizeId(q?.createdBy);
        if (creator) ids.add(creator);

        const modifier = normalizeId(
            q?.updatedBy ?? q?.modifiedBy ?? q?.editedBy
        );
        if (modifier) ids.add(modifier);
    }

    return Array.from(ids);
}

/**
 * Renders course topics and questions using MongoDB `_id` identifiers, showing
 * topic participants, enforcing owner-only direct edits/deletes, and providing
 * on-demand discussion channels ("public" and "coauthors") per question.
 *
 * @param {object} props
 * @returns {JSX.Element}
 */
export default function TopicsSection({
    courseId = "",
    topics = [],
    userId = "",
    isMember = false,
    isBg = false,
    getUserLabel,
    onOpenCreateTopic,
    onOpenRenameTopic,
    onDeleteOwnTopic,
    onOpenDeleteTopicProposal,
    onOpenCreateQuestion,
    onOpenEditOrProposeQuestion,
    onDeleteOwnQuestion,
    onOpenDeleteQuestionProposal
}) {
    const isMobile = useIsMobile(576);
    const currentUserId = normalizeId(userId);

    // Maps questionId -> "public" | "coauthors" | null (null = closed / not fetched yet)
    const [openDiscussionByQuestion, setOpenDiscussionByQuestion] = useState({});

    const firstTopicId = useMemo(
        () => (Array.isArray(topics) && topics.length > 0 ? normalizeId(topics[0]._id) : ""),
        [topics]
    );

    const [activeTopicKey, setActiveTopicKey] = useState(() =>
        firstTopicId ? [firstTopicId] : []
    );

    useEffect(() => {
        if (!Array.isArray(topics) || topics.length === 0) {
            setActiveTopicKey([]);
            return;
        }

        setActiveTopicKey((prev) => {
            const currentKey = Array.isArray(prev) ? normalizeId(prev[0]) : normalizeId(prev);
            const stillExists =
                currentKey && topics.some((t) => normalizeId(t._id) === currentKey);
            return stillExists ? [currentKey] : firstTopicId ? [firstTopicId] : [];
        });
    }, [topics, firstTopicId]);

    const handleToggleDiscussion = (qId, channel) => {
        const key = normalizeId(qId);
        if (!key) return;
        setOpenDiscussionByQuestion((prev) => ({
            ...prev,
            [key]: prev[key] === channel ? null : channel
        }));
    };

    const handleCollapseChange = (nextKeys) => {
        const arr = Array.isArray(nextKeys) ? nextKeys : nextKeys ? [nextKeys] : [];
        const currentKey = activeTopicKey[0];
        // When accordion is used, AntD passes the newly toggled key(s); keep the newly opened one
        const newlyOpened = arr.find((k) => k !== currentKey);
        if (newlyOpened !== undefined) {
            setActiveTopicKey([newlyOpened]);
        } else {
            setActiveTopicKey(arr.slice(-1));
        }
    };

    const renderTopicActions = (topic, topicId, isOwnTopic, canDirectlyDeleteTopic) => {
        if (!isMember) return null;

        return (
            <div
                style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: isMobile ? "flex-start" : "flex-end",
                    gap: 6,
                    marginTop: isMobile ? 8 : 0,
                    flexShrink: 0
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <Button
                    size="small"
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => onOpenCreateQuestion(topicId)}
                >
                    {isBg ? "Въпрос" : "Add Question"}
                </Button>

                {isOwnTopic && (
                    <Button
                        size="small"
                        className="collab-navy-action-btn"
                        icon={<EditOutlined />}
                        onClick={() => onOpenRenameTopic(topic)}
                    >
                        {isBg ? "Преименувай" : "Rename"}
                    </Button>
                )}

                {canDirectlyDeleteTopic ? (
                    <Popconfirm
                        overlayClassName="collab-navy-popconfirm"
                        title={
                            isBg
                                ? "Изтриване на темата?"
                                : "Delete this topic?"
                        }
                        description={
                            isBg
                                ? "Всички въпроси в темата ще бъдат премахнати."
                                : "All questions inside this topic will be removed."
                        }
                        okText={isBg ? "Изтрий" : "Delete"}
                        cancelText={isBg ? "Отказ" : "Cancel"}
                        okButtonProps={{ danger: true }}
                        cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
                        onConfirm={() => onDeleteOwnTopic(topic)}
                    >
                        <Button
                            size="small"
                            className="collab-navy-danger-btn"
                            icon={<DeleteOutlined />}
                        >
                            {isBg ? "Изтрий" : "Delete"}
                        </Button>
                    </Popconfirm>
                ) : (
                    <Button
                        size="small"
                        className="collab-navy-danger-btn"
                        icon={<AuditOutlined />}
                        onClick={() => onOpenDeleteTopicProposal(topic)}
                    >
                        {isBg ? "Предложи изтриване" : "Propose Delete"}
                    </Button>
                )}
            </div>
        );
    };

    const renderQuestionActions = (topicId, q, qId, isOwnQuestion) => {
        if (!isMember) return null;

        return (
            <div
                style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: isMobile ? "flex-start" : "flex-end",
                    alignItems: "flex-start",
                    gap: 8,
                    marginTop: isMobile ? 10 : 0,
                    flexShrink: 0
                }}
            >
                <Button
                    size="small"
                    className="collab-navy-action-btn"
                    icon={
                        isOwnQuestion ? (
                            <EditOutlined />
                        ) : (
                            <AuditOutlined />
                        )
                    }
                    onClick={() =>
                        onOpenEditOrProposeQuestion(topicId, q)
                    }
                >
                    {isOwnQuestion
                        ? isBg
                            ? "Редактирай"
                            : "Edit"
                        : isBg
                            ? "Предложи редакция"
                            : "Propose Edit"}
                </Button>

                {isOwnQuestion ? (
                    <Popconfirm
                        overlayClassName="collab-navy-popconfirm"
                        title={
                            isBg
                                ? "Изтриване на въпроса?"
                                : "Delete this question?"
                        }
                        okText={isBg ? "Изтрий" : "Delete"}
                        cancelText={isBg ? "Отказ" : "Cancel"}
                        okButtonProps={{ danger: true }}
                        cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
                        onConfirm={() =>
                            onDeleteOwnQuestion(topicId, qId)
                        }
                    >
                        <Button
                            className="collab-navy-danger-btn"
                            size="small"
                            icon={<DeleteOutlined />}
                        >
                            {isBg ? "Изтрий" : "Delete"}
                        </Button>
                    </Popconfirm>
                ) : (
                    <Button
                        className="collab-navy-danger-btn"
                        size="small"
                        icon={<AuditOutlined />}
                        onClick={() =>
                            onOpenDeleteQuestionProposal(topicId, q)
                        }
                    >
                        {isBg ? "Предложи изтриване" : "Propose Delete"}
                    </Button>
                )}
            </div>
        );
    };

    return (
        <Card
            className="collab-navy-card"
            styles={{ body: { padding: isMobile ? "12px" : "20px 24px" } }}
            title={
                <Space size={8} wrap style={{ color: "#ffffff" }}>
                    <span>{isBg ? "Теми и въпроси" : "Topics & Questions"}</span>
                    <Tag className="collab-navy-tag" style={{ margin: 0 }}>{topics.length}</Tag>
                </Space>
            }
        >
            {topics.length === 0 ? (
                <Empty
                    className="collab-navy-empty"
                    description={
                        isBg
                            ? "Все още няма добавени теми."
                            : "No topics in this course yet."
                    }
                >
                    {isMember && (
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={onOpenCreateTopic}
                        >
                            {isBg ? "Добави първа тема" : "Add First Topic"}
                        </Button>
                    )}
                </Empty>
            ) : (
                <Collapse
                    accordion
                    className="collab-navy-collapse"
                    activeKey={activeTopicKey}
                    onChange={handleCollapseChange}
                    items={topics.map((topic, topicIdx) => {
                        const topicId = normalizeId(topic._id) || `topic-${topicIdx}`;
                        const questions = Array.isArray(topic.questions)
                            ? topic.questions
                            : [];

                        const topicCreatorId = normalizeId(topic.createdBy);
                        const isOwnTopic = Boolean(
                            topicCreatorId &&
                            currentUserId &&
                            topicCreatorId === currentUserId
                        );

                        const hasOtherContributorQuestions = questions.some((q) => {
                            const qCreatorId = normalizeId(q?.createdBy);
                            return qCreatorId && (!topicCreatorId || qCreatorId !== topicCreatorId);
                        });

                        const canDirectlyDeleteTopic =
                            isOwnTopic && !hasOtherContributorQuestions;

                        const participantIds = getTopicParticipantIds(topic);

                        return {
                            key: topicId,
                            label: (
                                <div
                                    style={{
                                        display: "flex",
                                        flexDirection: isMobile ? "column" : "row",
                                        justifyContent: "space-between",
                                        alignItems: isMobile
                                            ? "stretch"
                                            : "center",
                                        gap: 8,
                                        width: "100%",
                                        minWidth: 0
                                    }}
                                >
                                    <Space wrap size={[6, 4]} style={{ minWidth: 0 }}>
                                        <Text
                                            strong
                                            style={{ overflowWrap: "anywhere", color: "#ffffff" }}
                                        >
                                            {topic.title}
                                        </Text>
                                        <Tag className="collab-navy-tag" style={{ margin: 0 }}>
                                            {questions.length}{" "}
                                            {isBg
                                                ? questions.length === 1
                                                    ? "въпрос"
                                                    : "въпроса"
                                                : questions.length === 1
                                                    ? "question"
                                                    : "questions"}
                                        </Tag>
                                        {participantIds.length > 0 && typeof getUserLabel === "function" && (
                                            <Text
                                                className="collab-navy-muted"
                                                style={{ fontSize: 12 }}
                                            >
                                                ·{" "}
                                                {participantIds
                                                    .map((id) => getUserLabel(id))
                                                    .join(", ")}
                                            </Text>
                                        )}
                                    </Space>

                                    {renderTopicActions(
                                        topic,
                                        topicId,
                                        isOwnTopic,
                                        canDirectlyDeleteTopic
                                    )}
                                </div>
                            ),
                            children:
                                questions.length === 0 ? (
                                    <Empty
                                        className="collab-navy-empty"
                                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                                        description={
                                            isBg
                                                ? "Няма въпроси в тази тема."
                                                : "No questions in this topic yet."
                                        }
                                    />
                                ) : (
                                    <List
                                        className="collab-navy-list"
                                        size="small"
                                        dataSource={questions}
                                        renderItem={(q, idx) => {
                                            const qId = normalizeId(q._id) || `${topicId}-q-${idx}`;
                                            const hasPersistedQuestionId = Boolean(normalizeId(q._id));
                                            const qCreatorId = normalizeId(q?.createdBy);
                                            const isOwnQuestion = Boolean(
                                                qCreatorId &&
                                                currentUserId &&
                                                qCreatorId === currentUserId
                                            );
                                            const isLastQuestion = idx === questions.length - 1;
                                            const activeChannel = openDiscussionByQuestion[qId] || null;

                                            return (
                                                <List.Item
                                                    key={qId}
                                                    style={{
                                                        display: "block",
                                                        padding: "14px 16px",
                                                        marginBottom: isLastQuestion ? 0 : 20,
                                                        borderRadius: 8,
                                                        background: "var(--collab-navy-surface)",
                                                        border: "1px solid var(--collab-navy-border)"
                                                    }}
                                                >
                                                    <div
                                                        style={{
                                                            display: "flex",
                                                            flexDirection: isMobile
                                                                ? "column"
                                                                : "row",
                                                            justifyContent:
                                                                "space-between",
                                                            alignItems: isMobile
                                                                ? "stretch"
                                                                : "flex-start",
                                                            gap: isMobile ? 0 : 12,
                                                            minWidth: 0
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                flex: 1,
                                                                minWidth: 0
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    display: "flex",
                                                                    flexWrap: "wrap",
                                                                    alignItems: "center",
                                                                    gap: 6,
                                                                    marginBottom: 8
                                                                }}
                                                            >
                                                                <Text
                                                                    strong
                                                                    style={{
                                                                        overflowWrap:
                                                                            "anywhere",
                                                                        color: "#ffffff"
                                                                    }}
                                                                >
                                                                    {idx + 1}.{" "}
                                                                    {q.question}
                                                                </Text>
                                                                {qCreatorId && typeof getUserLabel === "function" && (
                                                                    <Tag
                                                                        className="collab-navy-tag"
                                                                        style={{
                                                                            margin: 0
                                                                        }}
                                                                    >
                                                                        {getUserLabel(
                                                                            qCreatorId
                                                                        )}
                                                                    </Tag>
                                                                )}
                                                            </div>

                                                            <div
                                                                style={{
                                                                    display: "flex",
                                                                    flexDirection:
                                                                        "column",
                                                                    gap: 6,
                                                                    paddingLeft: 4
                                                                }}
                                                            >
                                                                {(
                                                                    q.options ||
                                                                    []
                                                                ).map((opt, optIdx) => {
                                                                    const optId = normalizeId(opt._id) || `${qId}-opt-${optIdx}`;
                                                                    return (
                                                                        <div
                                                                            key={optId}
                                                                            style={{
                                                                                display: "flex",
                                                                                alignItems:
                                                                                    "flex-start",
                                                                                gap: 6,
                                                                                minWidth: 0
                                                                            }}
                                                                        >
                                                                            <span
                                                                                style={{
                                                                                    flexShrink: 0,
                                                                                    marginTop: 2,
                                                                                    display: "inline-flex",
                                                                                    alignItems: "center",
                                                                                    justifyContent: "center",
                                                                                    width: 14,
                                                                                    height: 14,
                                                                                    borderRadius: "50%",
                                                                                    background: "var(--collab-navy-bg)"
                                                                                }}
                                                                            >
                                                                                {opt.isCorrect ? (
                                                                                    <CheckCircleFilled style={{ color: "#52c41a", fontSize: 14 }} />
                                                                                ) : (
                                                                                    <UserAddOutlined
                                                                                        style={{
                                                                                            opacity: 0
                                                                                        }}
                                                                                    />
                                                                                )}
                                                                            </span>
                                                                            <div
                                                                                style={{
                                                                                    minWidth: 0,
                                                                                    overflowWrap:
                                                                                        "anywhere"
                                                                                }}
                                                                            >
                                                                                <Text
                                                                                    strong={
                                                                                        opt.isCorrect
                                                                                    }
                                                                                    style={{
                                                                                        color: opt.isCorrect
                                                                                            ? "#95de64"
                                                                                            : "#ffffff"
                                                                                    }}
                                                                                >
                                                                                    {
                                                                                        opt.text
                                                                                    }
                                                                                </Text>
                                                                                {opt.explanation && (
                                                                                    <Text
                                                                                        className="collab-navy-muted"
                                                                                        style={{
                                                                                            fontSize: 12,
                                                                                            marginLeft: 6
                                                                                        }}
                                                                                    >
                                                                                        —{" "}
                                                                                        {
                                                                                            opt.explanation
                                                                                        }
                                                                                    </Text>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>

                                                        {renderQuestionActions(
                                                            topicId,
                                                            q,
                                                            qId,
                                                            isOwnQuestion
                                                        )}
                                                    </div>

                                                    {courseId && hasPersistedQuestionId && (
                                                        <div
                                                            style={{
                                                                marginTop: 12,
                                                                paddingTop: 10,
                                                                borderTop:
                                                                    "1px solid var(--collab-navy-border)"
                                                            }}
                                                        >
                                                            <Space size={8} wrap>
                                                                <Button
                                                                    size="small"
                                                                    type={
                                                                        activeChannel === "public"
                                                                            ? "primary"
                                                                            : "default"
                                                                    }
                                                                    className={
                                                                        activeChannel === "public"
                                                                            ? "collab-navy-primary-btn"
                                                                            : "collab-navy-action-btn"
                                                                    }
                                                                    icon={<MessageOutlined />}
                                                                    onClick={() =>
                                                                        handleToggleDiscussion(
                                                                            qId,
                                                                            "public"
                                                                        )
                                                                    }
                                                                >
                                                                    {isBg
                                                                        ? "Дискусия (самостоятелни тестове)"
                                                                        : "Solo Quiz Discussion"}
                                                                </Button>

                                                                {isMember && (
                                                                    <Button
                                                                        size="small"
                                                                        type={
                                                                            activeChannel === "coauthors"
                                                                                ? "primary"
                                                                                : "default"
                                                                        }
                                                                        className={
                                                                            activeChannel === "coauthors"
                                                                                ? "collab-navy-primary-btn"
                                                                                : "collab-navy-action-btn"
                                                                        }
                                                                        icon={<TeamOutlined />}
                                                                        onClick={() =>
                                                                            handleToggleDiscussion(
                                                                                qId,
                                                                                "coauthors"
                                                                            )
                                                                        }
                                                                    >
                                                                        {isBg
                                                                            ? "Само за съавтори"
                                                                            : "Co-authors Only"}
                                                                    </Button>
                                                                )}

                                                                {activeChannel && (
                                                                    <Button
                                                                        size="small"
                                                                        type="text"
                                                                        className="collab-navy-ghost-btn"
                                                                        icon={<CloseOutlined />}
                                                                        onClick={() =>
                                                                            handleToggleDiscussion(
                                                                                qId,
                                                                                activeChannel
                                                                            )
                                                                        }
                                                                    >
                                                                        {isBg ? "Скрий" : "Hide"}
                                                                    </Button>
                                                                )}
                                                            </Space>

                                                            {activeChannel && (
                                                                <QuestionDiscussion
                                                                    key={`${qId}-${activeChannel}`}
                                                                    courseId={courseId}
                                                                    questionId={normalizeId(q._id)}
                                                                    channel={activeChannel}
                                                                    canModerate={isMember}
                                                                />
                                                            )}
                                                        </div>
                                                    )}
                                                </List.Item>
                                            );
                                        }}
                                    />
                                )
                        };
                    })}
                />
            )}
        </Card>
    );
}