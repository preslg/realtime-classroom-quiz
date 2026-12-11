import React, { useEffect, useState } from "react";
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
    CheckCircleTwoTone,
    DeleteOutlined,
    EditOutlined,
    PlusOutlined,
    UserAddOutlined
} from "@ant-design/icons";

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

export default function TopicsSection({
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
    const [activeTopicKey, setActiveTopicKey] = useState(() =>
        topics.length > 0 ? [topics[0].id] : []
    );

    useEffect(() => {
        if (!Array.isArray(topics) || topics.length === 0) {
            setActiveTopicKey([]);
            return;
        }

        setActiveTopicKey((prev) => {
            const currentKey = Array.isArray(prev) ? prev[0] : prev;
            const stillExists =
                currentKey && topics.some((t) => t.id === currentKey);
            return stillExists ? [currentKey] : [topics[0].id];
        });
    }, [topics]);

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

    const renderTopicActions = (topic, isOwnTopic, canDirectlyDeleteTopic) => {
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
                    ghost
                    icon={<PlusOutlined />}
                    onClick={() => onOpenCreateQuestion(topic.id)}
                >
                    {isBg ? "Въпрос" : "Add Question"}
                </Button>

                {isOwnTopic && (
                    <Button
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => onOpenRenameTopic(topic)}
                    >
                        {isBg ? "Преименувай" : "Rename"}
                    </Button>
                )}

                {canDirectlyDeleteTopic ? (
                    <Popconfirm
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
                        onConfirm={() => onDeleteOwnTopic(topic)}
                    >
                        <Button
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                        >
                            {isBg ? "Изтрий" : "Delete"}
                        </Button>
                    </Popconfirm>
                ) : (
                    <Button
                        size="small"
                        danger
                        icon={<AuditOutlined />}
                        onClick={() => onOpenDeleteTopicProposal(topic)}
                    >
                        {isBg ? "Предложи изтриване" : "Propose Delete"}
                    </Button>
                )}
            </div>
        );
    };

    const renderQuestionActions = (topicId, q, isOwnQuestion) => {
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
                        title={
                            isBg
                                ? "Изтриване на въпроса?"
                                : "Delete this question?"
                        }
                        okText={isBg ? "Изтрий" : "Delete"}
                        cancelText={isBg ? "Отказ" : "Cancel"}
                        okButtonProps={{ danger: true }}
                        onConfirm={() =>
                            onDeleteOwnQuestion(topicId, q.id)
                        }
                    >
                        <Button
                            danger
                            size="small"
                            icon={<DeleteOutlined />}
                        >
                            {isBg ? "Изтрий" : "Delete"}
                        </Button>
                    </Popconfirm>
                ) : (
                    <Button
                        danger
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
            styles={{ body: { padding: isMobile ? "12px" : "20px 24px" } }}
            title={
                <Space size={8} wrap>
                    <span>{isBg ? "Теми и въпроси" : "Topics & Questions"}</span>
                    <Tag style={{ margin: 0 }}>{topics.length}</Tag>
                </Space>
            }
        >
            {topics.length === 0 ? (
                <Empty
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
                    activeKey={activeTopicKey}
                    onChange={handleCollapseChange}
                    items={topics.map((topic) => {
                        const questions = Array.isArray(topic.questions)
                            ? topic.questions
                            : [];
                        const isOwnTopic =
                            !topic.createdBy || topic.createdBy === userId;

                        const topicOwnerId = topic.createdBy || userId;
                        const hasOtherContributorQuestions = questions.some(
                            (q) => q?.createdBy && q.createdBy !== topicOwnerId
                        );
                        const canDirectlyDeleteTopic =
                            isOwnTopic && !hasOtherContributorQuestions;

                        const contributorIds = Array.from(
                            new Set(
                                [
                                    topic.createdBy,
                                    ...questions.map((q) => q?.createdBy)
                                ].filter(Boolean)
                            )
                        );

                        return {
                            key: topic.id,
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
                                            style={{ overflowWrap: "anywhere" }}
                                        >
                                            {topic.title}
                                        </Text>
                                        <Tag style={{ margin: 0 }}>
                                            {questions.length}{" "}
                                            {isBg
                                                ? questions.length === 1
                                                    ? "въпрос"
                                                    : "въпроса"
                                                : questions.length === 1
                                                    ? "question"
                                                    : "questions"}
                                        </Tag>
                                        {contributorIds.length > 0 && (
                                            <Text
                                                type="secondary"
                                                style={{ fontSize: 12 }}
                                            >
                                                ·{" "}
                                                {contributorIds
                                                    .map((id) => getUserLabel(id))
                                                    .join(", ")}
                                            </Text>
                                        )}
                                    </Space>

                                    {renderTopicActions(
                                        topic,
                                        isOwnTopic,
                                        canDirectlyDeleteTopic
                                    )}
                                </div>
                            ),
                            children:
                                questions.length === 0 ? (
                                    <Empty
                                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                                        description={
                                            isBg
                                                ? "Няма въпроси в тази тема."
                                                : "No questions in this topic yet."
                                        }
                                    />
                                ) : (
                                    <List
                                        size="small"
                                        dataSource={questions}
                                        renderItem={(q, idx) => {
                                            const isOwnQuestion =
                                                !q.createdBy ||
                                                q.createdBy === userId;

                                            return (
                                                <List.Item
                                                    key={q.id || idx}
                                                    style={{
                                                        display: "block",
                                                        paddingInline: 4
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
                                                                    marginBottom: 6
                                                                }}
                                                            >
                                                                <Text
                                                                    strong
                                                                    style={{
                                                                        overflowWrap:
                                                                            "anywhere"
                                                                    }}
                                                                >
                                                                    {idx + 1}.{" "}
                                                                    {q.question}
                                                                </Text>
                                                                {q.createdBy && (
                                                                    <Tag
                                                                        style={{
                                                                            margin: 0
                                                                        }}
                                                                    >
                                                                        {getUserLabel(
                                                                            q.createdBy
                                                                        )}
                                                                    </Tag>
                                                                )}
                                                            </div>

                                                            <div
                                                                style={{
                                                                    display: "flex",
                                                                    flexDirection:
                                                                        "column",
                                                                    gap: 4,
                                                                    paddingLeft: 4
                                                                }}
                                                            >
                                                                {(
                                                                    q.options ||
                                                                    []
                                                                ).map((opt) => (
                                                                    <div
                                                                        key={opt.id}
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
                                                                                marginTop: 2
                                                                            }}
                                                                        >
                                                                            {opt.isCorrect ? (
                                                                                <CheckCircleTwoTone twoToneColor="#52c41a" />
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
                                                                            >
                                                                                {
                                                                                    opt.text
                                                                                }
                                                                            </Text>
                                                                            {opt.explanation && (
                                                                                <Text
                                                                                    type="secondary"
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
                                                                ))}
                                                            </div>
                                                        </div>

                                                        {renderQuestionActions(
                                                            topic.id,
                                                            q,
                                                            isOwnQuestion
                                                        )}
                                                    </div>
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