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
        <div className="collab-navy-diff-box">
            {existingQ ? (
                <>
                    {promptChanged ? (
                        <div style={{ marginBottom: 8 }}>
                            <Text strong style={{ fontSize: 12, display: "block", color: "#ffffff" }}>
                                {isBg ? "Въпрос:" : "Question Prompt:"}
                            </Text>
                            <div>
                                <Text delete className="collab-navy-diff-removed" style={{ fontSize: 12 }}>
                                    {oldPrompt}
                                </Text>
                            </div>
                            <div>
                                <Text strong className="collab-navy-diff-added" style={{ fontSize: 12 }}>
                                    {newPrompt}
                                </Text>
                            </div>
                        </div>
                    ) : (
                        <div style={{ marginBottom: 8 }}>
                            <Text strong style={{ fontSize: 12, color: "#ffffff" }}>
                                {isBg ? "Въпрос:" : "Question:"}{" "}
                            </Text>
                            <Text style={{ fontSize: 12, color: "#ffffff" }}>{newPrompt}</Text>
                        </div>
                    )}

                    {optionChanges.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {optionChanges.map((item) => {
                                const optLabel = `${isBg ? "Опция" : "Option"} ${item.index + 1}`;
                                if (item.type === "added") {
                                    return (
                                        <div key={item.index} style={{ fontSize: 12 }}>
                                            <Tag className="collab-navy-tag">
                                                {isBg ? "Добавена" : "Added"}
                                            </Tag>
                                            <Text strong style={{ color: "#ffffff" }}>{optLabel}:</Text>{" "}
                                            <Text className="collab-navy-diff-added">{item.newText}</Text>
                                            {item.newCorrect && (
                                                <Tag className="collab-navy-tag" style={{ marginLeft: 6 }}>
                                                    {isBg ? "Верен" : "Correct"}
                                                </Tag>
                                            )}
                                        </div>
                                    );
                                }
                                if (item.type === "removed") {
                                    return (
                                        <div key={item.index} style={{ fontSize: 12 }}>
                                            <Tag className="collab-navy-tag">
                                                {isBg ? "Премахната" : "Removed"}
                                            </Tag>
                                            <Text strong style={{ color: "#ffffff" }}>{optLabel}:</Text>{" "}
                                            <Text delete className="collab-navy-diff-removed">
                                                {item.oldText}
                                            </Text>
                                        </div>
                                    );
                                }
                                return (
                                    <div key={item.index} style={{ fontSize: 12 }}>
                                        <Text strong style={{ color: "#ffffff" }}>{optLabel}: </Text>
                                        {item.textChanged && (
                                            <>
                                                <Text delete className="collab-navy-diff-removed">
                                                    {item.oldText}
                                                </Text>{" "}
                                                <span className="collab-navy-diff-arrow">→</span>{" "}
                                                <Text strong className="collab-navy-diff-added">
                                                    {item.newText}
                                                </Text>
                                            </>
                                        )}
                                        {item.correctChanged && (
                                            <Tag
                                                className="collab-navy-tag"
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
                                                <Text className="collab-navy-muted">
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
                        <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                            {isBg
                                ? "Няма промени в опциите."
                                : "No option changes."}
                        </Text>
                    )}
                </>
            ) : (
                <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                    {newPrompt}
                </Text>
            )}
        </div>
    );
}