import React from "react";
import { Button, Popconfirm, Space } from "antd";
import {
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
    onCopyInviteLink,
    onLeaveCourse
}) {
    return (
        <div
            style={{
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                marginBottom: 16
            }}
        >
            <Space wrap>
                {isMember && inviteCode && (
                    <Button
                        className="collab-navy-action-btn"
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
                        overlayClassName="collab-navy-popconfirm"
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
                        cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
                        onConfirm={onLeaveCourse}
                    >
                        <Button
                            className="collab-navy-danger-btn"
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