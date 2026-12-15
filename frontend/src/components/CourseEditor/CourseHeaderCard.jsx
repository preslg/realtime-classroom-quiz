import React from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import { EditOutlined, PlusOutlined, TeamOutlined } from "@ant-design/icons";

const { Title, Text } = Typography;

function getDisciplineName(ref, disciplineById) {
    if (!ref) return "";
    if (typeof ref === "object") {
        const directName = String(ref.name || "").trim();
        if (directName) return directName;
        if (ref._id && disciplineById?.get) {
            return String(disciplineById.get(String(ref._id))?.name || "").trim();
        }
        return "";
    }
    if (disciplineById?.get) {
        return String(disciplineById.get(String(ref).trim())?.name || "").trim();
    }
    return "";
}

export default function CourseHeaderCard({
    course,
    disciplineById,
    isMember = false,
    isBg = false,
    memberCount = 1,
    getUserLabel,
    onOpenCreateTopic,
    onOpenEditCourse
}) {
    if (!course) return null;

    const disciplineName = getDisciplineName(course.disciplineId, disciplineById);

    return (
        <Card className="collab-navy-card" style={{ marginBottom: 24 }}>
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
                    <Title level={3} style={{ margin: 0, color: "#ffffff" }}>
                        {course.title}
                    </Title>

                    {disciplineName && (
                        <Space
                            wrap
                            size={[6, 6]}
                            style={{ marginTop: 8 }}
                        >
                            <Tag className="collab-navy-tag" style={{ margin: 0 }}>
                                {isBg
                                    ? `Дисциплина: ${disciplineName}`
                                    : `Discipline: ${disciplineName}`}
                            </Tag>
                        </Space>
                    )}

                    <div style={{ marginTop: 12 }}>
                        <Space size={[6, 6]} wrap align="center">
                            <TeamOutlined style={{ color: "var(--collab-navy-text-light)" }} />
                            <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                                {isBg ? "Съсобственици:" : "Co-owners:"}
                            </Text>
                            {(course.members || []).map((m) => (
                                <Tag key={m.userId} className="collab-navy-tag">
                                    {getUserLabel(m.userId)}
                                </Tag>
                            ))}
                        </Space>
                    </div>
                </div>

                {isMember && (
                    <Space wrap>
                        <Button
                            className="collab-navy-action-btn"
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