import React from "react";
import { Button, Card, Empty, Space, Tag } from "antd";
import {
    CheckOutlined,
    CloseOutlined,
    DeleteOutlined
} from "@ant-design/icons";
import ProposalDiffView from "./ProposalDiffView";

function getProposalTypeLabel(type, isBg) {
    switch (type) {
        case "join_course":
            return isBg ? "Заявка за присъединяване" : "Join Course Request";
        case "edit_question":
            return isBg ? "Редакция на въпрос" : "Edit Question";
        case "delete_question":
            return isBg ? "Изтриване на въпрос" : "Delete Question";
        case "delete_topic":
            return isBg ? "Изтриване на тема" : "Delete Topic";
        case "edit_course":
            return isBg ? "Промяна на курса" : "Edit Course";
        default:
            return type;
    }
}

export default function ProposalsPanel({
    course,
    userId,
    isBg = false,
    votingKey = null,
    cancellingProposalId = null,
    onVote,
    onCancel,
    resolveName = (id) => id
}) {
    const openProposals = (course?.proposals || []).filter((p) => p.status === "open");
    if (openProposals.length === 0) {
        return null;
    }

    const formatActor = (id) => {
        if (!id) return "";
        const name = resolveName(id);
        return userId && id === userId
            ? `${name} (${isBg ? "Вие" : "You"})`
            : name;
    };

    const myOpenProposals = openProposals.filter((p) => p.proposedBy === userId);
    const otherOpenProposals = openProposals.filter((p) => p.proposedBy !== userId);

    const renderProposalCard = (proposal, isOwn) => {
        const topic = (course?.topics || []).find((t) => t.id === proposal.topicId);
        const question = topic?.questions?.find((q) => q.id === proposal.questionId);
        const myVote = (proposal.votes || []).find((v) => v.userId === userId)?.choice || null;

        const yesCount = proposal.yesCount ?? 0;
        const noCount = proposal.noCount ?? 0;
        const requiredYes = proposal.requiredYes ?? 1;
        const isCancelling = cancellingProposalId === proposal.id;
        const isVotingYes = votingKey === `${proposal.id}:yes`;
        const isVotingNo = votingKey === `${proposal.id}:no`;

        return (
            <div
                key={proposal.id}
                style={{
                    padding: 12,
                    borderRadius: 8,
                    border: "1px solid #e8e8e8",
                    background: "#fff"
                }}
            >
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap"
                    }}
                >
                    <Space wrap>
                        <Tag color="processing">
                            {getProposalTypeLabel(proposal.type, isBg)}
                        </Tag>
                        {proposal.proposedBy && (
                            <Tag>
                                {isBg ? "От:" : "By:"} {formatActor(proposal.proposedBy)}
                            </Tag>
                        )}
                        <Tag>
                            {isBg ? "За:" : "Yes:"} {yesCount} / {isBg ? "Нужни:" : "Need:"}{" "}
                            {requiredYes}
                        </Tag>
                        <Tag color={noCount > 0 ? "warning" : "default"}>
                            {isBg ? "Против:" : "No:"} {noCount}
                        </Tag>
                        {myVote && (
                            <Tag color={myVote === "yes" ? "success" : "error"}>
                                {isBg ? "Вашият глас:" : "Your vote:"}{" "}
                                {myVote === "yes"
                                    ? isBg
                                        ? "За"
                                        : "Yes"
                                    : isBg
                                        ? "Против"
                                        : "No"}
                            </Tag>
                        )}
                    </Space>

                    <Space>
                        {!isOwn && (
                            <>
                                <Button
                                    size="small"
                                    type={myVote === "yes" ? "primary" : "default"}
                                    icon={<CheckOutlined />}
                                    loading={isVotingYes}
                                    disabled={Boolean(votingKey)}
                                    onClick={() => onVote?.(proposal.id, "yes")}
                                >
                                    {isBg ? "За" : "Approve"}
                                </Button>
                                <Button
                                    size="small"
                                    danger={myVote === "no"}
                                    type={myVote === "no" ? "primary" : "default"}
                                    icon={<CloseOutlined />}
                                    loading={isVotingNo}
                                    disabled={Boolean(votingKey)}
                                    onClick={() => onVote?.(proposal.id, "no")}
                                >
                                    {isBg ? "Против" : "Reject"}
                                </Button>
                            </>
                        )}

                        {isOwn && (
                            <Button
                                size="small"
                                danger
                                icon={<DeleteOutlined />}
                                loading={isCancelling}
                                disabled={Boolean(cancellingProposalId)}
                                onClick={() => onCancel?.(proposal.id)}
                            >
                                {isBg ? "Отмени" : "Cancel"}
                            </Button>
                        )}
                    </Space>
                </div>

                {proposal.type === "join_course" && (
                    <div style={{ marginTop: 8, fontSize: 13 }}>
                        <strong>{isBg ? "Потребител:" : "User:"}</strong>{" "}
                        {formatActor(proposal.targetUserId || proposal.proposedBy)}
                    </div>
                )}

                {proposal.type === "edit_question" && (
                    <ProposalDiffView
                        proposal={proposal}
                        topic={topic}
                        isBg={isBg}
                        resolveName={formatActor}
                    />
                )}

                {proposal.type === "delete_question" && (
                    <div style={{ marginTop: 8, fontSize: 13 }}>
                        <strong>{isBg ? "Тема:" : "Topic:"}</strong>{" "}
                        {topic?.title || proposal.topicId} —{" "}
                        <strong>{isBg ? "Въпрос:" : "Question:"}</strong>{" "}
                        {question?.question || proposal.questionId}
                    </div>
                )}

                {proposal.type === "delete_topic" && (
                    <div style={{ marginTop: 8, fontSize: 13 }}>
                        <strong>{isBg ? "Тема за изтриване:" : "Topic to delete:"}</strong>{" "}
                        {topic?.title || proposal.topicId}
                    </div>
                )}

                {proposal.type === "edit_course" && proposal.proposedCourseMeta && (
                    <div style={{ marginTop: 8, fontSize: 13 }}>
                        {proposal.proposedCourseMeta.title && (
                            <div>
                                <strong>{isBg ? "Ново заглавие:" : "New title:"}</strong>{" "}
                                {proposal.proposedCourseMeta.title}
                            </div>
                        )}
                        {proposal.proposedCourseMeta.subject && (
                            <div>
                                <strong>{isBg ? "Нов предмет:" : "New subject:"}</strong>{" "}
                                {proposal.proposedCourseMeta.subject}
                            </div>
                        )}
                    </div>
                )}

                {proposal.reason && (
                    <div style={{ marginTop: 6, fontSize: 13, color: "#595959" }}>
                        <strong>{isBg ? "Причина:" : "Reason:"}</strong> {proposal.reason}
                    </div>
                )}
            </div>
        );
    };

    return (
        <Card
            title={
                <span>
                    {isBg ? "Отворени предложения за гласуване" : "Open Governance Proposals"}{" "}
                    <Tag color="blue">{openProposals.length}</Tag>
                </span>
            }
            style={{ marginBottom: 16 }}
        >
            {openProposals.length === 0 ? (
                <Empty
                    description={isBg ? "Няма активни предложения" : "No active proposals"}
                />
            ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {otherOpenProposals.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ fontWeight: 600, fontSize: 13, color: "#595959" }}>
                                {isBg ? "За гласуване" : "Needs Your Vote"} (
                                {otherOpenProposals.length})
                            </div>
                            {otherOpenProposals.map((p) => renderProposalCard(p, false))}
                        </div>
                    )}

                    {myOpenProposals.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ fontWeight: 600, fontSize: 13, color: "#595959" }}>
                                {isBg ? "Моите предложения" : "My Proposals"} (
                                {myOpenProposals.length})
                            </div>
                            {myOpenProposals.map((p) => renderProposalCard(p, true))}
                        </div>
                    )}
                </div>
            )}
        </Card>
    );
}