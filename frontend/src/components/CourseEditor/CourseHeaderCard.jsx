import React from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import {
    ArrowLeftOutlined,
    FolderAddOutlined,
    TeamOutlined
} from "@ant-design/icons";

const { Title, Text } = Typography;

export default function CourseHeaderCard({
    course,
    userId = "",
    canContribute = false,
    isBg = false,
    onBack,
    onOpenNewTopic,
    resolveName = (id) => id
}) {
    if (!course) return null;

    const members = Array.isArray(course.members) ? course.members : [];
    const formatMemberTag = (id) => {
        const label = resolveName(id);
        if (userId && id === userId) {
            return `${label} (${isBg ? "Вие" : "You"})`;
        }
        return label;
    };

    return (
        <Card style={{ marginBottom: 16 }}>
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap"
                }}
            >
                <div>
                    <Button
                        type="link"
                        icon={<ArrowLeftOutlined />}
                        onClick={onBack}
                        style={{ paddingLeft: 0, marginBottom: 4 }}
                    >
                        {isBg ? "Назад към курсовете" : "Back to Courses"}
                    </Button>

                    <Title level={3} style={{ margin: 0 }}>
                        {course.title}
                    </Title>

                    <Space wrap style={{ marginTop: 8 }}>
                        <Tag color="geekblue">{course.subject}</Tag>
                    </Space>

                    <div style={{ marginTop: 10 }}>
                        <Space wrap size={[6, 6]}>
                            <Text type="secondary">
                                <TeamOutlined style={{ marginRight: 4 }} />
                                {isBg ? "Съавтори:" : "Co-owners:"}
                            </Text>
                            {members.map((m) => (
                                <Tag
                                    key={m.userId}
                                    color={userId && m.userId === userId ? "blue" : "default"}
                                >
                                    {formatMemberTag(m.userId)}
                                </Tag>
                            ))}
                        </Space>
                    </div>
                </div>

                {canContribute && (
                    <Space wrap>
                        <Button
                            type="primary"
                            icon={<FolderAddOutlined />}
                            onClick={onOpenNewTopic}
                        >
                            {isBg ? "Нова тема" : "New Topic"}
                        </Button>
                    </Space>
                )}
            </div>
        </Card>
    );
}