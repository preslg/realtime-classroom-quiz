import React from "react";
import { Input, Modal, Space, Typography } from "antd";
import { ExclamationCircleOutlined } from "@ant-design/icons";

const { Text } = Typography;

export default function DeleteProposalModal({
    target = null,
    reason = "",
    isBg = false,
    submitting = false,
    onChangeReason,
    onOk,
    onCancel
}) {
    return (
        <Modal
            className="collab-navy-modal"
            style={{ maxWidth: "calc(100vw - 24px)" }}
            open={Boolean(target)}
            title={
                <Space style={{ color: "#ffffff" }}>
                    <ExclamationCircleOutlined style={{ color: "#ff7875" }} />
                    <span>
                        {isBg
                            ? "Предложение за изтриване (Гласуване)"
                            : "Propose Deletion (Majority Vote)"}
                    </span>
                </Space>
            }
            okText={isBg ? "Пусни за гласуване" : "Submit Proposal"}
            okButtonProps={{ danger: true }}
            cancelText={isBg ? "Отказ" : "Cancel"}
            cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
            confirmLoading={submitting}
            onOk={onOk}
            onCancel={onCancel}
            destroyOnHidden
        >
            <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
                <Text style={{ color: "#ffffff" }}>
                    {target?.kind === "topic"
                        ? isBg
                            ? `Изтриването на чужда тема изисква одобрение с мнозинство: „${target.label}“.`
                            : `Deleting a co-owner's topic requires a majority vote: "${target.label}".`
                        : isBg
                            ? `Изтриването на чужд въпрос изисква одобрение с мнозинство: „${target?.label}“.`
                            : `Deleting a co-owner's question requires a majority vote: "${target?.label}".`}
                </Text>
                <Input
                    className="collab-navy-input"
                    placeholder={
                        isBg
                            ? "Причина за изтриването (по избор)..."
                            : "Reason for deletion (optional)..."
                    }
                    value={reason}
                    onChange={(e) => onChangeReason?.(e.target.value)}
                />
            </Space>
        </Modal>
    );
}