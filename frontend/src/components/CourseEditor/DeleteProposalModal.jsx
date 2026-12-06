import React, { useEffect, useState } from "react";
import { Input, Modal } from "antd";

// Modal for entering a reason when submitting a delete_topic or delete_question proposal.
export default function DeleteProposalModal({
    target, // { kind: "topic" | "question", topicId, topicTitle, questionId, questionText } | null
    isBg = false,
    submitting = false,
    onCancel,
    onConfirm
}) {
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (target) {
            setReason("");
        }
    }, [target]);

    const isTopic = target?.kind === "topic";

    return (
        <Modal
            open={Boolean(target)}
            title={
                isTopic
                    ? isBg
                        ? "Предложи изтриване на тема"
                        : "Propose Topic Deletion"
                    : isBg
                        ? "Предложи изтриване на въпрос"
                        : "Propose Question Deletion"
            }
            okText={isBg ? "Изпрати предложение" : "Submit Proposal"}
            cancelText={isBg ? "Отказ" : "Cancel"}
            confirmLoading={submitting}
            onOk={() => onConfirm?.(reason.trim())}
            onCancel={onCancel}
            destroyOnClose
        >
            <div style={{ marginBottom: 10 }}>
                {isTopic ? (
                    <div>
                        <strong>{isBg ? "Тема:" : "Topic:"}</strong> {target?.topicTitle}
                    </div>
                ) : (
                    <div>
                        <strong>{isBg ? "Въпрос:" : "Question:"}</strong> {target?.questionText}
                    </div>
                )}
            </div>

            <Input.TextArea
                rows={3}
                placeholder={
                    isBg
                        ? "Причина за предложението (по избор)"
                        : "Reason for proposal (optional)"
                }
                value={reason}
                onChange={(e) => setReason(e.target.value)}
            />
        </Modal>
    );
}