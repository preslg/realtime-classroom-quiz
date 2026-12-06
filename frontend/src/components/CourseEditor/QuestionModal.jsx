import React, { useEffect, useState } from "react";
import { Button, Input, Modal, Radio, Select } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";

const DEFAULT_OPTIONS = () => [
    { id: "opt-1", text: "", isCorrect: true, explanation: "" },
    { id: "opt-2", text: "", isCorrect: false, explanation: "" }
];

export default function QuestionModal({
    open,
    mode = "create", // "create" | "edit" | "propose_edit"
    topics = [],
    defaultTopicId = "",
    initialQuestion = null,
    isBg = false,
    submitting = false,
    onCancel,
    onSubmit
}) {
    const [topicId, setTopicId] = useState(defaultTopicId || "");
    const [questionText, setQuestionText] = useState("");
    const [options, setOptions] = useState(DEFAULT_OPTIONS());
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (!open) return;

        setTopicId(defaultTopicId || topics[0]?.id || "");
        setReason("");

        if (initialQuestion && (mode === "edit" || mode === "propose_edit")) {
            setQuestionText(initialQuestion.question || "");
            const rawOpts =
                Array.isArray(initialQuestion.options) && initialQuestion.options.length >= 2
                    ? initialQuestion.options
                    : DEFAULT_OPTIONS();

            const firstCorrectIdx = Math.max(
                0,
                rawOpts.findIndex((opt) => Boolean(opt.isCorrect))
            );

            setOptions(
                rawOpts.map((opt, idx) => ({
                    id: opt.id || `opt-${idx + 1}`,
                    text: opt.text || "",
                    isCorrect: idx === firstCorrectIdx,
                    explanation: opt.explanation || ""
                }))
            );
        } else {
            setQuestionText("");
            setOptions(DEFAULT_OPTIONS());
        }
    }, [open, mode, topics, defaultTopicId, initialQuestion]);

    const handleOptionFieldChange = (index, field, value) => {
        setOptions((prev) =>
            prev.map((opt, i) => (i === index ? { ...opt, [field]: value } : opt))
        );
    };

    const handleSelectCorrectOption = (correctIndex) => {
        setOptions((prev) =>
            prev.map((opt, i) => ({
                ...opt,
                isCorrect: i === correctIndex
            }))
        );
    };

    const handleAddOption = () => {
        setOptions((prev) => [
            ...prev,
            {
                id: `opt-${prev.length + 1}`,
                text: "",
                isCorrect: false,
                explanation: ""
            }
        ]);
    };

    const handleRemoveOption = (index) => {
        if (options.length <= 2) return;
        const removedWasCorrect = options[index]?.isCorrect;
        const remaining = options.filter((_, i) => i !== index);
        if (removedWasCorrect && remaining.length > 0) {
            remaining[0] = { ...remaining[0], isCorrect: true };
        }
        setOptions(remaining);
    };

    const hasValidPrompt = Boolean(questionText.trim());
    const hasValidOptions =
        options.length >= 2 &&
        options.every((opt) => opt.text.trim().length > 0) &&
        options.filter((opt) => opt.isCorrect).length === 1;
    const hasTopic = Boolean(topicId);
    const isValid = hasTopic && hasValidPrompt && hasValidOptions;

    const handleOk = () => {
        if (!isValid) return;
        const activeCorrectIdx = Math.max(
            0,
            options.findIndex((opt) => Boolean(opt.isCorrect))
        );

        onSubmit?.({
            topicId,
            questionId: initialQuestion?.id || "",
            question: questionText.trim(),
            options: options.map((opt, idx) => ({
                id: opt.id || `opt-${idx + 1}`,
                text: opt.text.trim(),
                isCorrect: idx === activeCorrectIdx,
                explanation: (opt.explanation || "").trim()
            })),
            reason: reason.trim()
        });
    };

    const titleText =
        mode === "propose_edit"
            ? isBg
                ? "Предложи редакция на въпрос"
                : "Propose Question Edit"
            : mode === "edit"
                ? isBg
                    ? "Редактирай въпрос"
                    : "Edit Question"
                : isBg
                    ? "Нов въпрос"
                    : "Add Question";

    return (
        <Modal
            open={open}
            title={titleText}
            okText={
                mode === "propose_edit"
                    ? isBg
                        ? "Изпрати предложение"
                        : "Submit Proposal"
                    : isBg
                        ? "Запази"
                        : "Save"
            }
            cancelText={isBg ? "Отказ" : "Cancel"}
            confirmLoading={submitting}
            okButtonProps={{ disabled: !isValid }}
            onOk={handleOk}
            onCancel={onCancel}
            width={620}
            destroyOnClose
        >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                    <div style={{ marginBottom: 4, fontWeight: 500 }}>
                        {isBg ? "Тема" : "Topic"}
                    </div>
                    <Select
                        style={{ width: "100%" }}
                        value={topicId || undefined}
                        disabled={mode !== "create"}
                        placeholder={isBg ? "Избери тема" : "Select a topic"}
                        onChange={setTopicId}
                        options={topics.map((t) => ({
                            label: t.title,
                            value: t.id
                        }))}
                    />
                </div>

                <div>
                    <div style={{ marginBottom: 4, fontWeight: 500 }}>
                        {isBg ? "Текст на въпроса" : "Question prompt"}
                    </div>
                    <Input.TextArea
                        rows={2}
                        placeholder={isBg ? "Въведете въпроса..." : "Enter question prompt..."}
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                    />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontWeight: 500 }}>
                        {isBg ? "Опции за отговор" : "Answer options"}
                    </div>

                    {options.map((opt, idx) => (
                        <div
                            key={opt.id || idx}
                            style={{
                                padding: 10,
                                borderRadius: 8,
                                border: "1px solid #e8e8e8",
                                display: "flex",
                                flexDirection: "column",
                                gap: 6
                            }}
                        >
                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <Input
                                    placeholder={`${isBg ? "Опция" : "Option"} ${idx + 1}`}
                                    value={opt.text}
                                    onChange={(e) =>
                                        handleOptionFieldChange(idx, "text", e.target.value)
                                    }
                                />
                                {options.length > 2 && (
                                    <Button
                                        size="small"
                                        danger
                                        icon={<DeleteOutlined />}
                                        onClick={() => handleRemoveOption(idx)}
                                    />
                                )}
                            </div>

                            <div>
                                <Radio
                                    checked={Boolean(opt.isCorrect)}
                                    onChange={() => handleSelectCorrectOption(idx)}
                                >
                                    {isBg ? "Верен отговор" : "Correct answer"}
                                </Radio>
                            </div>

                            <Input
                                size="small"
                                placeholder={
                                    isBg
                                        ? "Обяснение към опцията (по избор)"
                                        : "Explanation for this option (optional)"
                                }
                                value={opt.explanation}
                                onChange={(e) =>
                                    handleOptionFieldChange(idx, "explanation", e.target.value)
                                }
                            />
                        </div>
                    ))}

                    <Button
                        type="dashed"
                        icon={<PlusOutlined />}
                        onClick={handleAddOption}
                    >
                        {isBg ? "Добави опция" : "Add Option"}
                    </Button>
                </div>

                {mode === "propose_edit" && (
                    <div>
                        <div style={{ marginBottom: 4, fontWeight: 500 }}>
                            {isBg ? "Причина за редакцията (по избор)" : "Reason for edit (optional)"}
                        </div>
                        <Input
                            placeholder={
                                isBg
                                    ? "Защо предлагате тази промяна?"
                                    : "Why are you proposing this change?"
                            }
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                        />
                    </div>
                )}
            </div>
        </Modal>
    );
}