import React from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import { EditOutlined, PlusOutlined, TeamOutlined } from "@ant-design/icons";

const { Title, Text } = Typography;

function getTaxonomyName(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return String(ref.name || "").trim();
    return "";
}

export default function CourseHeaderCard({
    course,
    isMember = false,
    isBg = false,
    memberCount = 1,
    getUserLabel,
    onOpenCreateTopic,
    onOpenEditCourse
}) {
    if (!course) return null;

    const departmentName = getTaxonomyName(course.departmentId);
    const disciplineName = getTaxonomyName(course.disciplineId);

    return (
        <Card style={{ marginBottom: 24 }}>
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                    gap: 16
                }}
            >
                <div>
                    <Title level={3} style={{ margin: 0 }}>
                        {course.title}
                    </Title>

                    {(departmentName || disciplineName) && (
                        <Space
                            wrap
                            size={[6, 6]}
                            style={{ marginTop: 8 }}
                        >
                            {departmentName && (
                                <Tag color="cyan" style={{ margin: 0 }}>
                                    {isBg
                                        ? `Департамент: ${departmentName}`
                                        : `Department: ${departmentName}`}
                                </Tag>
                            )}
                            {disciplineName && (
                                <Tag color="geekblue" style={{ margin: 0 }}>
                                    {isBg
                                        ? `Дисциплина: ${disciplineName}`
                                        : `Discipline: ${disciplineName}`}
                                </Tag>
                            )}
                        </Space>
                    )}

                    <div style={{ marginTop: 12 }}>
                        <Space size={[6, 6]} wrap align="center">
                            <TeamOutlined style={{ color: "#722ed1" }} />
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                {isBg ? "Съсобственици:" : "Co-owners:"}
                            </Text>
                            {(course.members || []).map((m) => (
                                <Tag key={m.userId} color="purple">
                                    {getUserLabel(m.userId)}
                                </Tag>
                            ))}
                        </Space>
                    </div>
                </div>

                {isMember && (
                    <Space wrap>
                        <Button
                            icon={<EditOutlined />}
                            onClick={onOpenEditCourse}
                        >
                            {memberCount <= 1
                                ? isBg
                                    ? "Редактирай курса"
                                    : "Edit Course Info"
                                : isBg
                                    ? "Предложи промяна"
                                    : "Propose Course Edit"}
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={onOpenCreateTopic}
                        >
                            {isBg ? "Нова тема" : "New Topic"}
                        </Button>
                    </Space>
                )}
            </div>
        </Card>
    );
}