import React from "react";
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
    return (
        <Card
            title={
                <Space size={8}>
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
                    defaultActiveKey={topics.map((t) => t.id)}
                    items={topics.map((topic) => {
                        const questions = Array.isArray(topic.questions)
                            ? topic.questions
                            : [];
                        const isOwnTopic =
                            !topic.createdBy || topic.createdBy === userId;

                        return {
                            key: topic.id,
                            label: (
                                <Space wrap>
                                    <Text strong>{topic.title}</Text>
                                    <Tag>
                                        {questions.length}{" "}
                                        {isBg
                                            ? questions.length === 1
                                                ? "въпрос"
                                                : "въпроса"
                                            : questions.length === 1
                                                ? "question"
                                                : "questions"}
                                    </Tag>
                                    {topic.createdBy && (
                                        <Text
                                            type="secondary"
                                            style={{ fontSize: 12 }}
                                        >
                                            · {getUserLabel(topic.createdBy)}
                                        </Text>
                                    )}
                                </Space>
                            ),
                            extra: isMember ? (
                                <Space
                                    size="small"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <Button
                                        size="small"
                                        type="primary"
                                        ghost
                                        icon={<PlusOutlined />}
                                        onClick={() =>
                                            onOpenCreateQuestion(topic.id)
                                        }
                                    >
                                        {isBg ? "Въпрос" : "Add Question"}
                                    </Button>

                                    {isOwnTopic && (
                                        <Button
                                            size="small"
                                            icon={<EditOutlined />}
                                            onClick={() =>
                                                onOpenRenameTopic(topic)
                                            }
                                        >
                                            {isBg ? "Преименувай" : "Rename"}
                                        </Button>
                                    )}

                                    {isOwnTopic ? (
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
                                            onConfirm={() =>
                                                onDeleteOwnTopic(topic)
                                            }
                                        >
                                            <Button
                                                size="small"
                                                danger
                                                icon={<DeleteOutlined />}
                                            />
                                        </Popconfirm>
                                    ) : (
                                        <Button
                                            size="small"
                                            danger
                                            icon={<AuditOutlined />}
                                            onClick={() =>
                                                onOpenDeleteTopicProposal(topic)
                                            }
                                        >
                                            {isBg
                                                ? "Предложи изтриване"
                                                : "Propose Delete"}
                                        </Button>
                                    )}
                                </Space>
                            ) : null,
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
                                                    actions={
                                                        isMember
                                                            ? [
                                                                <Button
                                                                    key="edit"
                                                                    type="link"
                                                                    size="small"
                                                                    icon={
                                                                        isOwnQuestion ? (
                                                                            <EditOutlined />
                                                                        ) : (
                                                                            <AuditOutlined />
                                                                        )
                                                                    }
                                                                    onClick={() =>
                                                                        onOpenEditOrProposeQuestion(
                                                                            topic.id,
                                                                            q
                                                                        )
                                                                    }
                                                                >
                                                                    {isOwnQuestion
                                                                        ? isBg
                                                                            ? "Редактирай"
                                                                            : "Edit"
                                                                        : isBg
                                                                            ? "Предложи редакция"
                                                                            : "Propose Edit"}
                                                                </Button>,
                                                                isOwnQuestion ? (
                                                                    <Popconfirm
                                                                        key="del-own"
                                                                        title={
                                                                            isBg
                                                                                ? "Изтриване на въпроса?"
                                                                                : "Delete this question?"
                                                                        }
                                                                        okText={
                                                                            isBg
                                                                                ? "Изтрий"
                                                                                : "Delete"
                                                                        }
                                                                        cancelText={
                                                                            isBg
                                                                                ? "Отказ"
                                                                                : "Cancel"
                                                                        }
                                                                        okButtonProps={{
                                                                            danger: true
                                                                        }}
                                                                        onConfirm={() =>
                                                                            onDeleteOwnQuestion(
                                                                                topic.id,
                                                                                q.id
                                                                            )
                                                                        }
                                                                    >
                                                                        <Button
                                                                            type="link"
                                                                            danger
                                                                            size="small"
                                                                            icon={
                                                                                <DeleteOutlined />
                                                                            }
                                                                        >
                                                                            {isBg
                                                                                ? "Изтрий"
                                                                                : "Delete"}
                                                                        </Button>
                                                                    </Popconfirm>
                                                                ) : (
                                                                    <Button
                                                                        key="prop-del"
                                                                        type="link"
                                                                        danger
                                                                        size="small"
                                                                        icon={
                                                                            <AuditOutlined />
                                                                        }
                                                                        onClick={() =>
                                                                            onOpenDeleteQuestionProposal(
                                                                                topic.id,
                                                                                q
                                                                            )
                                                                        }
                                                                    >
                                                                        {isBg
                                                                            ? "Предложи изтриване"
                                                                            : "Propose Delete"}
                                                                    </Button>
                                                                )
                                                            ]
                                                            : []
                                                    }
                                                >
                                                    <List.Item.Meta
                                                        title={
                                                            <Space wrap>
                                                                <Text>
                                                                    {idx + 1}.{" "}
                                                                    {q.question}
                                                                </Text>
                                                                {q.createdBy && (
                                                                    <Tag>
                                                                        {getUserLabel(
                                                                            q.createdBy
                                                                        )}
                                                                    </Tag>
                                                                )}
                                                            </Space>
                                                        }
                                                        description={
                                                            <Space
                                                                direction="vertical"
                                                                size={2}
                                                            >
                                                                {(
                                                                    q.options ||
                                                                    []
                                                                ).map((opt) => (
                                                                    <Space
                                                                        key={opt.id}
                                                                        size={6}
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
                                                                                    fontSize: 12
                                                                                }}
                                                                            >
                                                                                —{" "}
                                                                                {
                                                                                    opt.explanation
                                                                                }
                                                                            </Text>
                                                                        )}
                                                                    </Space>
                                                                ))}
                                                            </Space>
                                                        }
                                                    />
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