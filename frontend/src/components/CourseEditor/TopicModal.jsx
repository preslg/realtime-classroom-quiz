import React, { useEffect, useState } from "react";
import { Input, Modal } from "antd";

// Modal for creating a new topic or renaming an existing topic owned by the current user.
export default function TopicModal({
    open,
    mode = "create", // "create" | "rename"
    initialTitle = "",
    isBg = false,
    submitting = false,
    onCancel,
    onSubmit
}) {
    const [title, setTitle] = useState(initialTitle || "");

    useEffect(() => {
        if (open) {
            setTitle(initialTitle || "");
        }
    }, [open, initialTitle]);

    const handleOk = () => {
        const trimmed = title.trim();
        if (!trimmed) return;
        onSubmit?.(trimmed);
    };

    return (
        <Modal
            open={open}
            title={
                mode === "rename"
                    ? isBg
                        ? "Преименувай тема"
                        : "Rename Topic"
                    : isBg
                        ? "Нова тема"
                        : "New Topic"
            }
            okText={
                mode === "rename"
                    ? isBg
                        ? "Запази"
                        : "Save"
                    : isBg
                        ? "Създай"
                        : "Create"
            }
            cancelText={isBg ? "Отказ" : "Cancel"}
            confirmLoading={submitting}
            okButtonProps={{ disabled: !title.trim() }}
            onOk={handleOk}
            onCancel={onCancel}
            destroyOnClose
        >
            <Input
                placeholder={isBg ? "Заглавие на темата" : "Topic title"}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onPressEnter={handleOk}
                autoFocus
            />
        </Modal>
    );
}