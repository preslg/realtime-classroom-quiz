import React from "react";
import { Tag, Typography } from "antd";

const { Text } = Typography;

/**
 * Renders a visual diff between an existing question (`q._id`) and a proposed edit
 * (`proposal.proposedQuestion`).
 *
 * @param {object} props
 * @param {object} props.proposal - Governance proposal containing `questionId` and `proposedQuestion`.
 * @param {object|null} [props.targetTopic] - Parent topic object containing `questions` with `_id`.
 * @param {boolean} [props.isBg] - Whether UI labels render in Bulgarian.
 * @returns {JSX.Element|null}
 */
export default function ProposalDiffView({ proposal, targetTopic, isBg = false }) {
    const nextQ = proposal?.proposedQuestion;
    if (!nextQ) return null;

    const targetQuestionId = proposal.questionId || nextQ._id;
    const existingQ =
        (Array.isArray(targetTopic?.questions)
            ? targetTopic.questions.find((q) => q._id === targetQuestionId)
            : null) || null;

    const oldPrompt = existingQ?.question || "";
    const newPrompt = nextQ.question || "";
    const promptChanged = existingQ ? oldPrompt !== newPrompt : Boolean(newPrompt);

    const oldOpts = Array.isArray(existingQ?.options) ? existingQ.options : [];
    const newOpts = Array.isArray(nextQ.options) ? nextQ.options : [];
    const maxLen = Math.max(oldOpts.length, newOpts.length);

    const optionChanges = [];
    for (let i = 0; i < maxLen; i += 1) {
        const o = oldOpts[i];
        const n = newOpts[i];
        if (!o && n) {
            optionChanges.push({
                index: i,
                type: "added",
                newText: n.text,
                newCorrect: Boolean(n.isCorrect),
                newExplanation: n.explanation || ""
            });
        } else if (o && !n) {
            optionChanges.push({
                index: i,
                type: "removed",
                oldText: o.text,
                oldCorrect: Boolean(o.isCorrect)
            });
        } else if (o && n) {
            const textChanged = (o.text || "") !== (n.text || "");
            const correctChanged = Boolean(o.isCorrect) !== Boolean(n.isCorrect);
            const explanationChanged = (o.explanation || "") !== (n.explanation || "");

            if (textChanged || correctChanged || explanationChanged) {
                optionChanges.push({
                    index: i,
                    type: "modified",
                    textChanged,
                    correctChanged,
                    explanationChanged,
                    oldText: o.text,
                    newText: n.text,
                    oldCorrect: Boolean(o.isCorrect),
                    newCorrect: Boolean(n.isCorrect),
                    oldExplanation: o.explanation || "",
                    newExplanation: n.explanation || ""
                });
            }
        }
    }

    return (
        <div
            style={{
                marginTop: 8,
                padding: "8px 12px",
                borderRadius: 6,
                background: "#fafafa",
                border: "1px solid #f0f0f0"
            }}
        >
            {existingQ ? (
                <>
                    {promptChanged ? (
                        <div style={{ marginBottom: 8 }}>
                            <Text strong style={{ fontSize: 12, display: "block" }}>
                                {isBg ? "Въпрос:" : "Question Prompt:"}
                            </Text>
                            <div>
                                <Text delete type="danger" style={{ fontSize: 12 }}>
                                    {oldPrompt}
                                </Text>
                            </div>
                            <div>
                                <Text strong type="success" style={{ fontSize: 12 }}>
                                    {newPrompt}
                                </Text>
                            </div>
                        </div>
                    ) : (
                        <div style={{ marginBottom: 8 }}>
                            <Text strong style={{ fontSize: 12 }}>
                                {isBg ? "Въпрос:" : "Question:"}{" "}
                            </Text>
                            <Text style={{ fontSize: 12 }}>{newPrompt}</Text>
                        </div>
                    )}

                    {optionChanges.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {optionChanges.map((item) => {
                                const optLabel = `${isBg ? "Опция" : "Option"} ${item.index + 1}`;
                                if (item.type === "added") {
                                    return (
                                        <div key={item.index} style={{ fontSize: 12 }}>
                                            <Tag color="green">
                                                {isBg ? "Добавена" : "Added"}
                                            </Tag>
                                            <Text strong>{optLabel}:</Text>{" "}
                                            <Text type="success">{item.newText}</Text>
                                            {item.newCorrect && (
                                                <Tag color="success" style={{ marginLeft: 6 }}>
                                                    {isBg ? "Верен" : "Correct"}
                                                </Tag>
                                            )}
                                        </div>
                                    );
                                }
                                if (item.type === "removed") {
                                    return (
                                        <div key={item.index} style={{ fontSize: 12 }}>
                                            <Tag color="red">
                                                {isBg ? "Премахната" : "Removed"}
                                            </Tag>
                                            <Text strong>{optLabel}:</Text>{" "}
                                            <Text delete type="danger">
                                                {item.oldText}
                                            </Text>
                                        </div>
                                    );
                                }
                                return (
                                    <div key={item.index} style={{ fontSize: 12 }}>
                                        <Text strong>{optLabel}: </Text>
                                        {item.textChanged && (
                                            <>
                                                <Text delete type="danger">
                                                    {item.oldText}
                                                </Text>{" "}
                                                →{" "}
                                                <Text strong type="success">
                                                    {item.newText}
                                                </Text>
                                            </>
                                        )}
                                        {item.correctChanged && (
                                            <Tag
                                                color={item.newCorrect ? "success" : "default"}
                                                style={{ marginLeft: 6 }}
                                            >
                                                {item.newCorrect
                                                    ? isBg
                                                        ? "Верен отговор"
                                                        : "Marked Correct"
                                                    : isBg
                                                        ? "Не е верен"
                                                        : "Unmarked"}
                                            </Tag>
                                        )}
                                        {item.explanationChanged && (
                                            <div style={{ marginTop: 2 }}>
                                                <Text type="secondary">
                                                    {isBg ? "Обяснение:" : "Explanation:"}{" "}
                                                    {item.newExplanation || "—"}
                                                </Text>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            {isBg
                                ? "Няма промени в опциите."
                                : "No option changes."}
                        </Text>
                    )}
                </>
            ) : (
                <Text type="secondary" style={{ fontSize: 12 }}>
                    {newPrompt}
                </Text>
            )}
        </div>
    );
}