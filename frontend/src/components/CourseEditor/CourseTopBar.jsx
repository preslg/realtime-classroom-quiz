import React from "react";
import { Button, Popconfirm, Space } from "antd";
import {
    ArrowLeftOutlined,
    CheckOutlined,
    LinkOutlined,
    LogoutOutlined
} from "@ant-design/icons";

export default function CourseTopBar({
    isBg = false,
    isMember = false,
    inviteCode = "",
    copiedInvite = false,
    memberCount = 1,
    leavingCourse = false,
    onBack,
    onCopyInviteLink,
    onLeaveCourse
}) {
    return (
        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                marginBottom: 16
            }}
        >
            <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                onClick={onBack}
                style={{ paddingInline: 0 }}
            >
                {isBg ? "Обратно към моите курсове" : "Back to My Courses"}
            </Button>

            <Space wrap>
                {isMember && inviteCode && (
                    <Button
                        icon={
                            copiedInvite ? (
                                <CheckOutlined style={{ color: "#52c41a" }} />
                            ) : (
                                <LinkOutlined />
                            )
                        }
                        onClick={onCopyInviteLink}
                    >
                        {copiedInvite
                            ? isBg
                                ? "Копирано!"
                                : "Link Copied!"
                            : isBg
                                ? `Копирай покана (${inviteCode})`
                                : `Copy Invite (${inviteCode})`}
                    </Button>
                )}

                {isMember && (
                    <Popconfirm
                        title={
                            memberCount <= 1
                                ? isBg
                                    ? "Напускане и изтриване на курса?"
                                    : "Leave and delete this course?"
                                : isBg
                                    ? "Напускане на курса?"
                                    : "Leave this course?"
                        }
                        description={
                            memberCount <= 1
                                ? isBg
                                    ? "Вие сте единственият съсобственик — курсът ще бъде изтрит."
                                    : "You are the only co-owner — the course will be deleted."
                                : isBg
                                    ? "Ще загубите достъп за редакция и гласуване."
                                    : "You will no longer be able to edit or vote in this course."
                        }
                        okText={isBg ? "Напусни" : "Leave"}
                        cancelText={isBg ? "Отказ" : "Cancel"}
                        okButtonProps={{ danger: true }}
                        onConfirm={onLeaveCourse}
                    >
                        <Button
                            danger
                            icon={<LogoutOutlined />}
                            loading={leavingCourse}
                        >
                            {isBg ? "Напусни курса" : "Leave Course"}
                        </Button>
                    </Popconfirm>
                )}
            </Space>
        </div>
    );
}