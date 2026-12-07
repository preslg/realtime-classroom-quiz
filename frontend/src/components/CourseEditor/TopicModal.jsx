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
            open={open}
            title={
                editingTopic
                    ? isBg
                        ? "Преименуване на тема"
                        : "Rename Topic"
                    : isBg
                        ? "Нова тема"
                        : "Create New Topic"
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
            cancelText={isBg ? "Отказ" : "Cancel"}
            confirmLoading={saving}
            onOk={onOk}
            onCancel={onCancel}
            destroyOnClose
        >
            <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
                <Form.Item
                    name="title"
                    label={isBg ? "Заглавие на темата" : "Topic Title"}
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