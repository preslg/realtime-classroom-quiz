import React from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import { PlusOutlined, TeamOutlined } from "@ant-design/icons";

const { Title, Text } = Typography;

export default function CourseHeaderCard({
    course,
    isMember = false,
    isBg = false,
    getUserLabel,
    onOpenCreateTopic
}) {
    if (!course) return null;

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
                    <Space wrap align="center">
                        <Title level={3} style={{ margin: 0 }}>
                            {course.title}
                        </Title>
                        <Tag color="geekblue">{course.subject}</Tag>
                    </Space>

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
                    <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={onOpenCreateTopic}
                    >
                        {isBg ? "Нова тема" : "New Topic"}
                    </Button>
                )}
            </div>
        </Card>
    );
}