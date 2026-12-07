import React from "react";
import {
    Badge,
    Button,
    Card,
    Divider,
    Empty,
    Space,
    Tag,
    Typography
} from "antd";
import {
    AuditOutlined,
    CheckOutlined,
    CloseOutlined
} from "@ant-design/icons";
import ProposalDiffView from "./ProposalDiffView";

const { Text } = Typography;

export default function ProposalsSection({
    topics = [],
    myOpenProposals = [],
    incomingOpenProposals = [],
    userId = "",
    isBg = false,
    votingKey = null,
    cancellingProposalId = null,
    getUserLabel,
    onCancelProposal,
    onVoteProposal
}) {
    const totalOpenCount = incomingOpenProposals.length + myOpenProposals.length;

    const renderProposalBody = (proposal) => {
        const proposer = getUserLabel(proposal.proposedBy);
        const targetTopic = topics.find((t) => t.id === proposal.topicId);

        switch (proposal.type) {
            case "join_course": {
                const applicant = getUserLabel(proposal.targetUserId);
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag color="cyan">
                            {isBg ? "Заявка за присъединяване" : "Join Request"}
                        </Tag>
                        <Text strong>{applicant}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "иска да стане съсобственик в курса."
                                : "wants to join as a co-owner."}
                        </Text>
                    </div>
                );
            }

            case "edit_question":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag color="gold">
                            {isBg ? "Редакция на въпрос" : "Edit Question"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага промени по въпрос в „${targetTopic?.title || "тема"}“:`
                                : `proposes changes to a question in "${targetTopic?.title || "topic"}":`}
                        </Text>
                        <ProposalDiffView
                            proposal={proposal}
                            targetTopic={targetTopic}
                            isBg={isBg}
                        />
                    </div>
                );

            case "delete_question":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag color="red">
                            {isBg ? "Изтриване на въпрос" : "Delete Question"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага изтриване на въпрос от „${targetTopic?.title || "тема"}“.`
                                : `proposes deleting a question from "${targetTopic?.title || "topic"}".`}
                        </Text>
                    </div>
                );

            case "delete_topic":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag color="red">
                            {isBg ? "Изтриване на тема" : "Delete Topic"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага изтриване на тема „${targetTopic?.title || proposal.topicId}“.`
                                : `proposes deleting topic "${targetTopic?.title || proposal.topicId}".`}
                        </Text>
                    </div>
                );

            case "edit_course":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag color="blue">
                            {isBg ? "Промяна на курса" : "Update Course Info"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "предлага промяна на информацията за курса:"
                                : "proposes updating course info:"}
                        </Text>
                        <div style={{ marginTop: 4 }}>
                            {proposal.proposedCourseMeta?.title && (
                                <div>
                                    <Text strong>
                                        {isBg ? "Заглавие:" : "Title:"}{" "}
                                    </Text>
                                    <Text>{proposal.proposedCourseMeta.title}</Text>
                                </div>
                            )}
                            {proposal.proposedCourseMeta?.subject && (
                                <div>
                                    <Text strong>
                                        {isBg ? "Предмет:" : "Subject:"}{" "}
                                    </Text>
                                    <Text>{proposal.proposedCourseMeta.subject}</Text>
                                </div>
                            )}
                        </div>
                    </div>
                );

            default:
                return null;
        }
    };

    return (
        <Card
            style={{ marginBottom: 24 }}
            styles={{ body: { padding: "12px 12px" } }}
            title={
                <Space size={8} wrap>
                    <AuditOutlined />
                    <span>
                        {isBg
                            ? "Отворени предложения за гласуване"
                            : "Open Proposals (Majority Vote)"}
                    </span>
                    <Badge count={totalOpenCount} size="small" />
                </Space>
            }
        >
            {totalOpenCount === 0 ? (
                <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                        isBg
                            ? "Няма отворени предложения в момента."
                            : "No open proposals right now."
                    }
                />
            ) : (
                <>
                    {myOpenProposals.length > 0 && (
                        <div style={{ marginBottom: 20 }}>
                            <Text
                                strong
                                style={{ display: "block", marginBottom: 10 }}
                            >
                                {isBg
                                    ? `Вашите отворени предложения (${myOpenProposals.length})`
                                    : `Your Open Proposals (${myOpenProposals.length})`}
                            </Text>

                            <div
                                style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                    width: "100%"
                                }}
                            >
                                {myOpenProposals.map((proposal) => (
                                    <Card key={proposal.id} size="small">
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "flex-start",
                                                gap: 12,
                                                flexWrap: "wrap"
                                            }}
                                        >
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                {renderProposalBody(proposal)}
                                                {proposal.reason && (
                                                    <div
                                                        style={{
                                                            marginTop: 4,
                                                            overflowWrap: "anywhere"
                                                        }}
                                                    >
                                                        <Text
                                                            type="secondary"
                                                            style={{ fontSize: 12 }}
                                                        >
                                                            {isBg
                                                                ? "Причина:"
                                                                : "Reason:"}{" "}
                                                            {proposal.reason}
                                                        </Text>
                                                    </div>
                                                )}
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        flexWrap: "wrap",
                                                        alignItems: "center",
                                                        gap: 6,
                                                        marginTop: 8
                                                    }}
                                                >
                                                    <Tag color="green" style={{ margin: 0 }}>
                                                        {isBg ? "За:" : "Yes:"}{" "}
                                                        {proposal.yesCount}
                                                    </Tag>
                                                    <Tag color="volcano" style={{ margin: 0 }}>
                                                        {isBg
                                                            ? "Против:"
                                                            : "No:"}{" "}
                                                        {proposal.noCount}
                                                    </Tag>
                                                    <Text
                                                        type="secondary"
                                                        style={{ fontSize: 12 }}
                                                    >
                                                        {isBg
                                                            ? `Нужни са ${proposal.requiredYes} „За“`
                                                            : `Needs ${proposal.requiredYes} Yes`}
                                                    </Text>
                                                </div>
                                            </div>

                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    gap: 8
                                                }}
                                            >
                                                <Button
                                                    danger
                                                    size="small"
                                                    icon={<CloseOutlined />}
                                                    loading={
                                                        cancellingProposalId ===
                                                        proposal.id
                                                    }
                                                    disabled={Boolean(
                                                        cancellingProposalId
                                                    )}
                                                    onClick={() =>
                                                        onCancelProposal(proposal.id)
                                                    }
                                                >
                                                    {isBg ? "Отмени" : "Cancel"}
                                                </Button>
                                            </div>
                                        </div>
                                    </Card>
                                ))}
                            </div>

                            {incomingOpenProposals.length > 0 && (
                                <Divider style={{ margin: "16px 0" }} />
                            )}
                        </div>
                    )}

                    {incomingOpenProposals.length > 0 && (
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 12,
                                width: "100%"
                            }}
                        >
                            {myOpenProposals.length > 0 && (
                                <Text strong>
                                    {isBg
                                        ? `Предложения от съсобственици (${incomingOpenProposals.length})`
                                        : `Co-Owner Proposals to Vote On (${incomingOpenProposals.length})`}
                                </Text>
                            )}

                            {incomingOpenProposals.map((proposal) => {
                                const myVote = Array.isArray(proposal.votes)
                                    ? proposal.votes.find(
                                        (v) => v.userId === userId
                                    )?.choice || null
                                    : null;
                                const yesKey = `${proposal.id}:yes`;
                                const noKey = `${proposal.id}:no`;

                                return (
                                    <Card key={proposal.id} size="small">
                                        {renderProposalBody(proposal)}

                                        {proposal.reason && (
                                            <div
                                                style={{
                                                    marginTop: 6,
                                                    overflowWrap: "anywhere"
                                                }}
                                            >
                                                <Text
                                                    type="secondary"
                                                    style={{ fontSize: 12 }}
                                                >
                                                    {isBg
                                                        ? "Причина:"
                                                        : "Reason:"}{" "}
                                                    {proposal.reason}
                                                </Text>
                                            </div>
                                        )}

                                        <Divider style={{ margin: "10px 0" }} />

                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                flexWrap: "wrap",
                                                gap: 8
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    alignItems: "center",
                                                    gap: 6
                                                }}
                                            >
                                                <Tag color="green" style={{ margin: 0 }}>
                                                    {isBg ? "За:" : "Yes:"}{" "}
                                                    {proposal.yesCount}
                                                </Tag>
                                                <Tag color="volcano" style={{ margin: 0 }}>
                                                    {isBg
                                                        ? "Против:"
                                                        : "No:"}{" "}
                                                    {proposal.noCount}
                                                </Tag>
                                                <Text
                                                    type="secondary"
                                                    style={{ fontSize: 12 }}
                                                >
                                                    {isBg
                                                        ? `Нужни са ${proposal.requiredYes} „За“`
                                                        : `Needs ${proposal.requiredYes} Yes`}
                                                </Text>
                                            </div>

                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    gap: 8
                                                }}
                                            >
                                                <Button
                                                    size="small"
                                                    type={
                                                        myVote === "yes"
                                                            ? "primary"
                                                            : "default"
                                                    }
                                                    icon={<CheckOutlined />}
                                                    loading={
                                                        votingKey === yesKey
                                                    }
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        onVoteProposal(
                                                            proposal.id,
                                                            "yes"
                                                        )
                                                    }
                                                >
                                                    {isBg
                                                        ? "За"
                                                        : "Vote Yes"}
                                                </Button>
                                                <Button
                                                    size="small"
                                                    danger={myVote === "no"}
                                                    type={
                                                        myVote === "no"
                                                            ? "primary"
                                                            : "default"
                                                    }
                                                    icon={<CloseOutlined />}
                                                    loading={
                                                        votingKey === noKey
                                                    }
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        onVoteProposal(
                                                            proposal.id,
                                                            "no"
                                                        )
                                                    }
                                                >
                                                    {isBg
                                                        ? "Против"
                                                        : "Vote No"}
                                                </Button>
                                            </div>
                                        </div>
                                    </Card>
                                );
                            })}
                        </div>
                    )}
                </>
            )}
        </Card>
    );
}