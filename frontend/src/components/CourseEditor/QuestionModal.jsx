import React from "react";
import {
    Alert,
    Button,
    Card,
    Form,
    Input,
    Modal,
    Radio,
    Space,
    Typography
} from "antd";
import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";

const { Text } = Typography;
const { TextArea } = Input;

export default function QuestionModal({
    open = false,
    mode = "create", // "create" | "edit" | "propose"
    isBg = false,
    saving = false,
    form,
    initialValues,
    onOk,
    onCancel
}) {
    return (
        <Modal
            open={open}
            width={640}
            style={{ maxWidth: "calc(100vw - 24px)" }}
            title={
                mode === "create"
                    ? isBg
                        ? "Добавяне на въпрос"
                        : "Add Question"
                    : mode === "edit"
                        ? isBg
                            ? "Редактиране на въпрос"
                            : "Edit Question"
                        : isBg
                            ? "Предложи редакция на въпрос (Гласуване)"
                            : "Propose Question Edit (Majority Vote)"
            }
            okText={
                mode === "propose"
                    ? isBg
                        ? "Пусни за гласуване"
                        : "Submit Proposal"
                    : isBg
                        ? "Запази"
                        : "Save"
            }
            cancelText={isBg ? "Отказ" : "Cancel"}
            confirmLoading={saving}
            onOk={onOk}
            onCancel={onCancel}
            destroyOnClose
        >
            <Form
                form={form}
                layout="vertical"
                style={{ marginTop: 12 }}
                initialValues={initialValues}
            >
                {mode === "propose" && (
                    <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 14 }}
                        message={
                            isBg
                                ? "Този въпрос е създаден от друг съсобственик. Редакцията ще бъде изпратена за гласуване с мнозинство."
                                : "This question belongs to a co-owner. Your changes will be submitted for a majority vote."
                        }
                    />
                )}

                <Form.Item
                    name="question"
                    label={isBg ? "Текст на въпроса" : "Question Prompt"}
                    rules={[
                        {
                            required: true,
                            message: isBg
                                ? "Въведете текст на въпроса"
                                : "Please enter a question prompt"
                        }
                    ]}
                >
                    <TextArea
                        rows={2}
                        placeholder={
                            isBg
                                ? "Въведете въпроса..."
                                : "Enter your question..."
                        }
                    />
                </Form.Item>

                <Form.Item
                    name="correctIndex"
                    label={isBg ? "Верен отговор" : "Correct Option"}
                >
                    <Radio.Group style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {[0, 1, 2, 3].map((idx) => (
                            <Radio key={idx} value={idx}>
                                {isBg ? `Опция ${idx + 1}` : `Option ${idx + 1}`}
                            </Radio>
                        ))}
                    </Radio.Group>
                </Form.Item>

                <Form.List name="options">
                    {(fields, { add, remove }) => (
                        <>
                            {fields.map((field, index) => (
                                <Card
                                    key={field.key}
                                    size="small"
                                    style={{ marginBottom: 10 }}
                                    title={
                                        <Space wrap>
                                            <Text strong>
                                                {isBg
                                                    ? `Отговор ${index + 1}`
                                                    : `Option ${index + 1}`}
                                            </Text>
                                            {fields.length > 2 && (
                                                <Button
                                                    type="text"
                                                    danger
                                                    size="small"
                                                    icon={<MinusCircleOutlined />}
                                                    onClick={() => remove(field.name)}
                                                />
                                            )}
                                        </Space>
                                    }
                                >
                                    <Form.Item
                                        name={[field.name, "text"]}
                                        rules={[
                                            {
                                                required: true,
                                                message: isBg
                                                    ? "Текстът на отговора е задължителен"
                                                    : "Option text is required"
                                            }
                                        ]}
                                        style={{ marginBottom: 8 }}
                                    >
                                        <Input
                                            placeholder={
                                                isBg
                                                    ? "Текст на отговора"
                                                    : "Option text"
                                            }
                                        />
                                    </Form.Item>
                                    <Form.Item
                                        name={[field.name, "explanation"]}
                                        style={{ marginBottom: 0 }}
                                    >
                                        <Input
                                            placeholder={
                                                isBg
                                                    ? "Обяснение (по избор)"
                                                    : "Explanation (optional)"
                                            }
                                        />
                                    </Form.Item>
                                </Card>
                            ))}
                            {fields.length < 6 && (
                                <Button
                                    type="dashed"
                                    block
                                    icon={<PlusOutlined />}
                                    onClick={() =>
                                        add({ text: "", explanation: "" })
                                    }
                                >
                                    {isBg ? "Добави опция" : "Add Option"}
                                </Button>
                            )}
                        </>
                    )}
                </Form.List>

                {mode === "propose" && (
                    <Form.Item
                        name="reason"
                        label={
                            isBg
                                ? "Причина за редакцията (по избор)"
                                : "Reason for Edit (optional)"
                        }
                        style={{ marginTop: 14, marginBottom: 0 }}
                    >
                        <Input
                            placeholder={
                                isBg
                                    ? "Пояснете защо предлагате промяната..."
                                    : "Briefly explain why you suggest this edit..."
                            }
                        />
                    </Form.Item>
                )}
            </Form>
        </Modal>
    );
}