import React from "react";
import { Form, Input, Modal } from "antd";

export default function TopicModal({
    open = false,
    editingTopic = null,
    isBg = false,
    saving = false,
    form,
    onOk,
    onCancel
}) {
    return (
        <Modal
            className="collab-navy-modal"
            style={{ maxWidth: "calc(100vw - 24px)" }}
            open={open}
            title={
                <span style={{ color: "#ffffff" }}>
                    {editingTopic
                        ? isBg
                            ? "Преименуване на тема"
                            : "Rename Topic"
                        : isBg
                            ? "Нова тема"
                            : "Create New Topic"}
                </span>
            }
            okText={
                editingTopic
                    ? isBg
                        ? "Запази"
                        : "Save"
                    : isBg
                        ? "Създай"
                        : "Create"
            }
            okButtonProps={{ type: "primary" }}
            cancelText={isBg ? "Отказ" : "Cancel"}
            cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
            confirmLoading={saving}
            onOk={onOk}
            onCancel={onCancel}
            destroyOnHidden
        >
            <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
                <Form.Item
                    name="title"
                    label={
                        <span style={{ color: "#ffffff" }}>
                            {isBg ? "Заглавие на темата" : "Topic Title"}
                        </span>
                    }
                    rules={[
                        {
                            required: true,
                            message: isBg
                                ? "Въведете заглавие на темата"
                                : "Please enter a topic title"
                        }
                    ]}
                >
                    <Input
                        className="collab-navy-input"
                        placeholder={
                            isBg
                                ? "напр. Променливи и типове данни"
                                : "e.g., Variables & Data Types"
                        }
                    />
                </Form.Item>
            </Form>
        </Modal>
    );
}