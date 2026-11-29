import React, { useCallback, useEffect, useState } from "react";
import { Card, Space, NoticeBar, Tag } from "antd-mobile";
import {
    CheckCircleOutline,
    CloseCircleOutline,
    ExclamationCircleOutline
} from "antd-mobile-icons";
import { socket } from "../socket";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";

const statusTagStyle = {
    padding: "8px 16px",
    fontSize: "14px",
    height: "auto",
    lineHeight: 1.4,
    whiteSpace: "normal",
    maxWidth: "100%",
    display: "inline-block"
};

function LivePulseIcon() {
    return (
        <span
            aria-hidden="true"
            style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 14,
                height: 14,
                flexShrink: 0
            }}
        >
            <span className="live-pulse-ring" />
            <span
                style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    backgroundColor: "#1677ff",
                    position: "relative",
                    zIndex: 1
                }}
            />
        </span>
    );
}

export default function StudentScreen({ roomId }) {
    const { lang } = useLanguage();
    const t = TRANSLATIONS[lang];

    const storageKey = `quiz_student_id_${roomId}`;

    const [studentId, setStudentId] = useState(() => {
        try {
            return sessionStorage.getItem(storageKey);
        } catch {
            return null;
        }
    });

    const [joined, setJoined] = useState(false);
    const [roomMeta, setRoomMeta] = useState(null);

    const [questionState, setQuestionState] = useState({
        currentQuestionIndex: 0,
        isRevealed: false,
        currentQuestion: null
    });

    const [selectedOptionId, setSelectedOptionId] = useState(null);

    const resetRoom = useCallback(() => {
        try {
            sessionStorage.removeItem(storageKey);
        } catch {
            // Ignore storage errors.
        }

        setStudentId(null);
        setJoined(false);
        setRoomMeta(null);
        setQuestionState({
            currentQuestionIndex: 0,
            isRevealed: false,
            currentQuestion: null
        });
        setSelectedOptionId(null);
    }, [storageKey]);

    const applyStudentState = useCallback(
        (data) => {
            if (!data) return;

            if (data.studentId) {
                setStudentId(data.studentId);

                try {
                    sessionStorage.setItem(storageKey, data.studentId);
                } catch {
                    // Ignore storage errors.
                }
            }

            setJoined(true);

            setRoomMeta({
                roomId: data.roomId,
                title: data.title,
                totalQuestions: data.totalQuestions ?? 1,
                studentCount: data.studentCount ?? 1
            });

            setQuestionState({
                currentQuestionIndex: data.currentQuestionIndex ?? 0,
                isRevealed: Boolean(data.isRevealed),
                currentQuestion: data.currentQuestion ?? null
            });

            setSelectedOptionId(data.mySelectedOptionId ?? null);
        },
        [storageKey]
    );

    // Join the room and let the server assign or restore the student ID.
    useEffect(() => {
        if (!roomId) return;

        let active = true;

        const joinRoom = () => {
            let savedId;

            try {
                savedId = sessionStorage.getItem(storageKey) || undefined;
            } catch {
                savedId = undefined;
            }

            socket.emit(
                "student:join",
                { roomId, studentId: savedId },
                (res) => {
                    if (!active) return;

                    if (res?.ok && res.state) {
                        applyStudentState(res.state);
                    } else {
                        resetRoom();
                    }
                }
            );
        };

        if (socket.connected) {
            joinRoom();
        }

        socket.on("connect", joinRoom);

        return () => {
            active = false;
            socket.off("connect", joinRoom);
        };
    }, [roomId, storageKey, applyStudentState, resetRoom]);

    // Listen for room updates.
    useEffect(() => {
        const handleQuestionSync = (delta) => {
            if (!delta) return;

            setQuestionState((prev) => {
                const indexChanged =
                    delta.currentQuestionIndex != null &&
                    delta.currentQuestionIndex !== prev.currentQuestionIndex;

                if (indexChanged) {
                    setSelectedOptionId(null);
                }

                return {
                    currentQuestionIndex:
                        delta.currentQuestionIndex ?? prev.currentQuestionIndex,
                    isRevealed: Boolean(delta.isRevealed),
                    currentQuestion: delta.currentQuestion ?? prev.currentQuestion
                };
            });
        };

        const handlePresence = ({ studentCount }) => {
            setRoomMeta((prev) =>
                prev
                    ? { ...prev, studentCount: studentCount ?? prev.studentCount }
                    : prev
            );
        };

        socket.on("room:state", applyStudentState);
        socket.on("room:questionSync", handleQuestionSync);
        socket.on("room:presence", handlePresence);
        socket.on("room:closed", resetRoom);

        return () => {
            socket.off("room:state", applyStudentState);
            socket.off("room:questionSync", handleQuestionSync);
            socket.off("room:presence", handlePresence);
            socket.off("room:closed", resetRoom);
        };
    }, [applyStudentState, resetRoom]);

    const submitAnswer = (optionId) => {
        if (
            !joined ||
            !studentId ||
            questionState.isRevealed ||
            !questionState.currentQuestion
        ) {
            return;
        }

        const previousSelection = selectedOptionId;
        setSelectedOptionId(optionId);

        socket.emit(
            "student:submitAnswer",
            {
                roomId,
                studentId,
                optionId
            },
            (res) => {
                if (!res?.ok) {
                    setSelectedOptionId(previousSelection);
                }
            }
        );
    };

    if (!joined || !roomMeta || !questionState.currentQuestion) {
        return (
            <div style={{ padding: 40, textAlign: "center" }}>
                {t.waitingForRoom}
            </div>
        );
    }

    const {
        currentQuestion,
        currentQuestionIndex,
        isRevealed
    } = questionState;

    const { totalQuestions } = roomMeta;

    return (
        <div
            style={{
                padding: 16,
                maxWidth: 500,
                margin: "0 auto",
                paddingBottom: 40,
                boxSizing: "border-box"
            }}
        >
            <style>{`
        @keyframes liveRadarPulse {
          0% {
            transform: scale(0.75);
            opacity: 0.85;
          }
          70%, 100% {
            transform: scale(2.1);
            opacity: 0;
          }
        }

        .live-pulse-ring {
          position: absolute;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background-color: #1677ff;
          animation: liveRadarPulse 1.8s
            cubic-bezier(0.24, 0, 0.38, 1) infinite;
        }
      `}</style>

            <NoticeBar
                icon={<LivePulseIcon />}
                content={t.questionOf(currentQuestionIndex + 1, totalQuestions)}
                color="info"
                style={{ "--height": "auto", padding: "10px 12px" }}
            />

            <Card style={{ marginTop: 16 }}>
                <h2 style={{ margin: 0, overflowWrap: "anywhere" }}>
                    {currentQuestion.question}
                </h2>
            </Card>

            <div style={{ marginTop: 16 }}>
                <Space direction="vertical" block style={{ "--gap": "12px" }}>
                    {currentQuestion.options.map((opt) => {
                        const isSelected = selectedOptionId === opt.id;
                        const isCorrectOption = Boolean(opt.isCorrect);

                        const cardStyle = {
                            padding: "16px",
                            borderRadius: "8px",
                            border: "1px solid #e5e5e5",
                            background: "#fff",
                            cursor: isRevealed ? "default" : "pointer",
                            boxSizing: "border-box"
                        };

                        if (!isRevealed && isSelected) {
                            cardStyle.border = "2px solid #1677ff";
                            cardStyle.background = "#e6f4ff";
                        }

                        if (isRevealed) {
                            if (isCorrectOption && isSelected) {
                                cardStyle.border = "2px solid #389e0d";
                                cardStyle.background = "#f6ffed";
                            } else if (isCorrectOption) {
                                cardStyle.border = "2px dashed #52c41a";
                                cardStyle.background = "#fcffe6";
                            } else if (isSelected) {
                                cardStyle.border = "2px solid #ff4d4f";
                                cardStyle.background = "#fff2f0";
                            } else {
                                cardStyle.opacity = 0.78;
                            }
                        }

                        return (
                            <div
                                key={opt.id}
                                style={cardStyle}
                                onClick={() => submitAnswer(opt.id)}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "flex-start",
                                        gap: 8
                                    }}
                                >
                                    <span
                                        style={{
                                            fontSize: 16,
                                            fontWeight:
                                                isSelected || (isRevealed && isCorrectOption)
                                                    ? "bold"
                                                    : "normal",
                                            overflowWrap: "anywhere"
                                        }}
                                    >
                                        {opt.text}
                                    </span>

                                    {isRevealed && (
                                        <Space
                                            direction="vertical"
                                            align="end"
                                            style={{ "--gap": "4px", flexShrink: 0 }}
                                        >
                                            {isCorrectOption && (
                                                <Tag color="success">{t.correct}</Tag>
                                            )}

                                            {isSelected && (
                                                <Tag
                                                    color={isCorrectOption ? "primary" : "danger"}
                                                    fill={isCorrectOption ? "solid" : "outline"}
                                                >
                                                    {!isCorrectOption && <CloseCircleOutline />}{" "}
                                                    {t.yourPick}
                                                </Tag>
                                            )}
                                        </Space>
                                    )}
                                </div>

                                {isRevealed && opt.explanation && (
                                    <div
                                        style={{
                                            marginTop: 10,
                                            padding: "8px 12px",
                                            background: isCorrectOption ? "#f6ffed" : "#fffbe6",
                                            border: `1px solid ${isCorrectOption ? "#b7eb8f" : "#ffe58f"
                                                }`,
                                            borderRadius: 6,
                                            fontSize: 13,
                                            color: isCorrectOption ? "#237804" : "#d48806",
                                            overflowWrap: "anywhere",
                                            display: "flex",
                                            alignItems: "flex-start",
                                            gap: 8
                                        }}
                                    >
                                        {isCorrectOption ? (
                                            <CheckCircleOutline
                                                aria-label={t.explanationLabel}
                                                style={{
                                                    fontSize: 16,
                                                    marginTop: 1,
                                                    flexShrink: 0
                                                }}
                                            />
                                        ) : (
                                            <ExclamationCircleOutline
                                                aria-label={t.explanationLabel}
                                                style={{
                                                    fontSize: 16,
                                                    marginTop: 1,
                                                    flexShrink: 0
                                                }}
                                            />
                                        )}
                                        <span>{opt.explanation}</span>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </Space>
            </div>

            <div style={{ marginTop: 24, textAlign: "center" }}>
                {isRevealed ? (
                    <Tag
                        color="warning"
                        fill="outline"
                        style={statusTagStyle}
                    >
                        {t.waitingForNextQuestion}
                    </Tag>
                ) : selectedOptionId != null ? (
                    <Tag
                        color="primary"
                        fill="outline"
                        style={statusTagStyle}
                    >
                        {t.answerSubmittedHint}
                    </Tag>
                ) : (
                    <Tag
                        color="default"
                        fill="outline"
                        style={statusTagStyle}
                    >
                        {t.selectAnswerPrompt}
                    </Tag>
                )}
            </div>
        </div>
    );
}