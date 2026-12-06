import React from "react";
import { Tag } from "antd";

// Renders clear diffs for edit_question proposals, 
// separating prompt changes, option text changes, right-answer (isCorrect) changes, and explanation changes.

export default function ProposalDiffView({
    proposal,
    topic,
    isBg = false,
    resolveName = (id) => id
}) {
    if (!proposal || proposal.type !== "edit_question") {
        return null;
    }

    const existingQuestion = topic?.questions?.find((q) => q.id === proposal.questionId);
    const proposedQuestion = proposal.proposedQuestion || {};

    const oldPrompt = existingQuestion?.question || "";
    const newPrompt = proposedQuestion.question || "";
    const promptChanged = existingQuestion ? oldPrompt !== newPrompt : Boolean(newPrompt);

    const oldOptions = Array.isArray(existingQuestion?.options) ? existingQuestion.options : [];
    const newOptions = Array.isArray(proposedQuestion.options) ? proposedQuestion.options : [];
    const maxLen = Math.max(oldOptions.length, newOptions.length);

    const optionDiffs = [];
    for (let i = 0; i < maxLen; i += 1) {
        const prevOpt = oldOptions[i] || null;
        const nextOpt = newOptions[i] || null;

        const prevText = prevOpt?.text || "";
        const nextText = nextOpt?.text || "";
        const prevCorrect = Boolean(prevOpt?.isCorrect);
        const nextCorrect = Boolean(nextOpt?.isCorrect);
        const prevExplanation = prevOpt?.explanation || "";
        const nextExplanation = nextOpt?.explanation || "";

        const textChanged = Boolean(prevOpt && nextOpt && prevText !== nextText);
        const correctChanged = Boolean(prevOpt && nextOpt && prevCorrect !== nextCorrect);
        const explanationChanged = Boolean(
            prevOpt && nextOpt && prevExplanation !== nextExplanation
        );
        const addedOption = Boolean(!prevOpt && nextOpt);
        const removedOption = Boolean(prevOpt && !nextOpt);

        if (
            textChanged ||
            correctChanged ||
            explanationChanged ||
            addedOption ||
            removedOption
        ) {
            optionDiffs.push({
                index: i,
                prevOpt,
                nextOpt,
                textChanged,
                correctChanged,
                explanationChanged,
                addedOption,
                removedOption
            });
        }
    }

    return (
        <div
            style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 8,
                background: "#fafafa",
                border: "1px solid #f0f0f0",
                fontSize: 13
            }}
        >
            <div style={{ marginBottom: 6, color: "#595959" }}>
                <strong>{isBg ? "Тема:" : "Topic:"}</strong>{" "}
                {topic?.title || proposal.topicId || "—"}
                {proposal.proposedBy && (
                    <span style={{ marginLeft: 10 }}>
                        <strong>{isBg ? "Предложил:" : "Proposed by:"}</strong>{" "}
                        {resolveName(proposal.proposedBy)}
                    </span>
                )}
            </div>

            {promptChanged && (
                <div style={{ marginBottom: 8 }}>
                    <div style={{ fontWeight: 600, marginBottom: 2 }}>
                        {isBg ? "Въпрос:" : "Question prompt:"}
                    </div>
                    {existingQuestion && (
                        <div style={{ color: "#cf1322", textDecoration: "line-through" }}>
                            {oldPrompt}
                        </div>
                    )}
                    <div style={{ color: "#389e0d", fontWeight: 500 }}>{newPrompt}</div>
                </div>
            )}

            {optionDiffs.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontWeight: 600 }}>
                        {isBg ? "Промени по опциите:" : "Option changes:"}
                    </div>
                    {optionDiffs.map((diff) => {
                        const label = `${isBg ? "Опция" : "Option"} #${diff.index + 1}`;

                        if (diff.addedOption) {
                            return (
                                <div key={diff.index} style={{ color: "#389e0d" }}>
                                    <Tag color="green">
                                        {isBg ? "Добавена" : "Added"}
                                    </Tag>{" "}
                                    {label}: {diff.nextOpt.text}
                                    {diff.nextOpt.isCorrect && (
                                        <Tag color="success" style={{ marginLeft: 6 }}>
                                            {isBg ? "Верен отговор" : "Correct answer"}
                                        </Tag>
                                    )}
                                </div>
                            );
                        }

                        if (diff.removedOption) {
                            return (
                                <div key={diff.index} style={{ color: "#cf1322" }}>
                                    <Tag color="red">
                                        {isBg ? "Премахната" : "Removed"}
                                    </Tag>{" "}
                                    {label}: {diff.prevOpt.text}
                                </div>
                            );
                        }

                        return (
                            <div
                                key={diff.index}
                                style={{
                                    padding: "6px 8px",
                                    borderRadius: 6,
                                    background: "#fff",
                                    border: "1px solid #e8e8e8"
                                }}
                            >
                                <div style={{ fontWeight: 500, marginBottom: 2 }}>{label}</div>

                                {diff.textChanged && (
                                    <div>
                                        <span style={{ color: "#8c8c8c" }}>
                                            {isBg ? "Текст:" : "Text:"}{" "}
                                        </span>
                                        <span style={{ color: "#cf1322", textDecoration: "line-through" }}>
                                            {diff.prevOpt.text}
                                        </span>{" "}
                                        →{" "}
                                        <span style={{ color: "#389e0d", fontWeight: 500 }}>
                                            {diff.nextOpt.text}
                                        </span>
                                    </div>
                                )}

                                {diff.correctChanged && (
                                    <div style={{ marginTop: 2 }}>
                                        <Tag color={diff.nextOpt.isCorrect ? "success" : "warning"}>
                                            {diff.nextOpt.isCorrect
                                                ? isBg
                                                    ? "Маркиран като верен отговор"
                                                    : "Marked as correct answer"
                                                : isBg
                                                    ? "Снет верен отговор"
                                                    : "Unmarked as correct answer"}
                                        </Tag>
                                    </div>
                                )}

                                {diff.explanationChanged && (
                                    <div style={{ marginTop: 2, fontSize: 12, color: "#595959" }}>
                                        {isBg ? "Обяснение:" : "Explanation:"}{" "}
                                        <span>{diff.nextOpt.explanation || "—"}</span>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {!promptChanged && optionDiffs.length === 0 && (
                <div style={{ color: "#8c8c8c" }}>
                    {isBg
                        ? "Няма видими разлики спрямо текущия въпрос."
                        : "No visual differences compared to current question."}
                </div>
            )}
        </div>
    );
}