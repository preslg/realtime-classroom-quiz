import React from "react";
import { Button, Card, Collapse, Empty, List, Space, Tag, Typography } from "antd";
import {
    CheckCircleFilled,
    DeleteOutlined,
    EditOutlined,
    PlusOutlined
} from "@ant-design/icons";

const { Text } = Typography;

// Renders topics and their questions, 
// routing edits/deletes of owned items directly and other members' items through proposals.
export default function TopicsAccordion({
    topics = [],
    userId,
    canContribute = false,
    isBg = false,
    activeTopicKeys = [],
    onChangeActiveTopics,
    onAddQuestionToTopic,
    onRenameTopic,
    onRequestDeleteTopic,
    onEditOrProposeQuestion,
    onDeleteOrProposeQuestion,
    resolveName = (id) => id
}) {
    if (!Array.isArray(topics) || topics.length === 0) {
        return (
            <Card title={isBg ? "Теми и въпроси" : "Topics & Questions"}>
                <Empty
                    description={
                        isBg
                            ? "Все още няма добавени теми в този курс."
                            : "No topics in this course yet."
                    }
                />
            </Card>
        );
    }

    const items = topics.map((topic) => {
        const isTopicOwner = Boolean(userId && topic.createdBy === userId);
        const questions = Array.isArray(topic.questions) ? topic.questions : [];

        return {
            key: topic.id,
            label: (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        paddingRight: 8
                    }}
                >
                    <Space wrap>
                        <strong>{topic.title}</strong>
                        <Tag>
                            {questions.length}{" "}
                            {isBg ? "въпроса" : questions.length === 1 ? "question" : "questions"}
                        </Tag>
                        {topic.createdBy && (
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                {isBg ? "от" : "by"} {resolveName(topic.createdBy)}
                            </Text>
                        )}
                    </Space>

                    {canContribute && (
                        <Space
                            size="small"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <Button
                                size="small"
                                icon={<PlusOutlined />}
                                onClick={() => onAddQuestionToTopic?.(topic.id)}
                            >
                                {isBg ? "Въпрос" : "Question"}
                            </Button>

                            {isTopicOwner && (
                                <Button
                                    size="small"
                                    icon={<EditOutlined />}
                                    onClick={() => onRenameTopic?.(topic)}
                                >
                                    {isBg ? "Преименувай" : "Rename"}
                                </Button>
                            )}

                            <Button
                                size="small"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() => onRequestDeleteTopic?.(topic, isTopicOwner)}
                            >
                                {isTopicOwner
                                    ? isBg
                                        ? "Изтрий"
                                        : "Delete"
                                    : isBg
                                        ? "Предложи изтриване"
                                        : "Propose Delete"}
                            </Button>
                        </Space>
                    )}
                </div>
            ),
            children:
                questions.length === 0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={
                            isBg ? "Няма въпроси в тази тема." : "No questions in this topic."
                        }
                    />
                ) : (
                    <List
                        dataSource={questions}
                        rowKey={(q) => q.id}
                        renderItem={(q, idx) => {
                            const isQuestionOwner = Boolean(userId && q.createdBy === userId);

                            return (
                                <List.Item
                                    actions={
                                        canContribute
                                            ? [
                                                <Button
                                                    key="edit"
                                                    size="small"
                                                    icon={<EditOutlined />}
                                                    onClick={() =>
                                                        onEditOrProposeQuestion?.(
                                                            topic,
                                                            q,
                                                            isQuestionOwner
                                                        )
                                                    }
                                                >
                                                    {isQuestionOwner
                                                        ? isBg
                                                            ? "Редактирай"
                                                            : "Edit"
                                                        : isBg
                                                            ? "Предложи редакция"
                                                            : "Propose Edit"}
                                                </Button>,
                                                <Button
                                                    key="delete"
                                                    size="small"
                                                    danger
                                                    icon={<DeleteOutlined />}
                                                    onClick={() =>
                                                        onDeleteOrProposeQuestion?.(
                                                            topic,
                                                            q,
                                                            isQuestionOwner
                                                        )
                                                    }
                                                >
                                                    {isQuestionOwner
                                                        ? isBg
                                                            ? "Изтрий"
                                                            : "Delete"
                                                        : isBg
                                                            ? "Предложи изтриване"
                                                            : "Propose Delete"}
                                                </Button>
                                            ]
                                            : []
                                    }
                                >
                                    <List.Item.Meta
                                        title={
                                            <div>
                                                <Text strong>
                                                    {idx + 1}. {q.question}
                                                </Text>
                                                {q.createdBy && (
                                                    <Text
                                                        type="secondary"
                                                        style={{ marginLeft: 8, fontSize: 12 }}
                                                    >
                                                        ({resolveName(q.createdBy)})
                                                    </Text>
                                                )}
                                            </div>
                                        }
                                        description={
                                            <ul
                                                style={{
                                                    margin: "6px 0 0",
                                                    paddingLeft: 18
                                                }}
                                            >
                                                {(q.options || []).map((opt) => (
                                                    <li
                                                        key={opt.id}
                                                        style={{
                                                            color: opt.isCorrect
                                                                ? "#389e0d"
                                                                : "inherit",
                                                            fontWeight: opt.isCorrect ? 500 : 400
                                                        }}
                                                    >
                                                        {opt.isCorrect && (
                                                            <CheckCircleFilled
                                                                style={{
                                                                    color: "#52c41a",
                                                                    marginRight: 6
                                                                }}
                                                            />
                                                        )}
                                                        <span>{opt.text}</span>
                                                        {opt.explanation && (
                                                            <span
                                                                style={{
                                                                    color: "#8c8c8c",
                                                                    fontWeight: 400,
                                                                    marginLeft: 6
                                                                }}
                                                            >
                                                                — {opt.explanation}
                                                            </span>
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        }
                                    />
                                </List.Item>
                            );
                        }}
                    />
                )
        };
    });

    return (
        <Card title={isBg ? "Теми и въпроси" : "Topics & Questions"}>
            <Collapse
                activeKey={activeTopicKeys}
                onChange={onChangeActiveTopics}
                items={items}
            />
        </Card>
    );
}