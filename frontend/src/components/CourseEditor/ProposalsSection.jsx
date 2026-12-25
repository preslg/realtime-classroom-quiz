import React, { useEffect, useRef, useState } from "react";
import {
    Badge,
    Button,
    Card,
    Divider,
    Empty,
    Tag,
    Typography
} from "antd";
import {
    AuditOutlined,
    CheckOutlined,
    ClockCircleOutlined,
    CloseOutlined
} from "@ant-design/icons";
import ProposalDiffView from "./ProposalDiffView";

const { Text } = Typography;

const COUNTDOWN_TICK_MS = 15 * 1000;

function resolveTaxonomyLabel(ref, lookupMap) {
    if (!ref) return "";
    if (typeof ref === "object") {
        if (ref.name) return String(ref.name).trim();
        if (ref._id) {
            const idStr = String(ref._id).trim();
            return lookupMap?.get(idStr)?.name || idStr;
        }
        return "";
    }
    const idStr = String(ref).trim();
    if (!idStr) return "";
    return lookupMap?.get(idStr)?.name || idStr;
}

function getProposalExpiryMs(proposal) {
    console.log(proposal);
    if (!proposal?.expiresAt) return null;
    const ts = new Date(proposal.expiresAt).getTime();
    return Number.isNaN(ts) ? null : ts;
}

function formatRemainingCountdown(proposal, isBg, nowMs) {
    const expiryMs = getProposalExpiryMs(proposal);
    if (expiryMs == null) return null;

    const diffMs = expiryMs - nowMs;
    if (diffMs <= 0) {
        return isBg ? "Изтича / приключва..." : "Settling...";
    }

    const totalSeconds = Math.floor(diffMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return isBg
            ? `Остават ${hours}ч ${minutes}м`
            : `${hours}h ${minutes}m left`;
    }
    if (minutes > 0) {
        return isBg
            ? `Остават ${minutes}м ${seconds}с`
            : `${minutes}m ${seconds}s left`;
    }
    return isBg ? `Остават ${seconds}с` : `${seconds}s left`;
}

/**
 * Renders open governance proposals (user's own proposals and incoming co-owner proposals)
 * using MongoDB `_id` values (`proposal._id`, `topic._id`), with live countdowns driven
 * by backend `expiresAt` timestamps and a one-shot expiry refresh callback.
 *
 * @param {object} props
 * @param {Array<object>} [props.topics] - Course topics (`{ _id, title, questions }`).
 * @param {Array<object>} [props.myOpenProposals] - Open proposals created by `userId`.
 * @param {Array<object>} [props.incomingOpenProposals] - Open proposals from other members/applicants.
 * @param {string} [props.userId] - Current user's profile `_id`.
 * @param {boolean} [props.isBg] - Whether UI text should render in Bulgarian.
 * @param {string|null} [props.votingKey] - Active vote key `${proposal._id}:yes|no`.
 * @param {string|null} [props.cancellingProposalId] - `_id` of proposal currently being cancelled.
 * @param {Function} props.getUserLabel - Resolves a user's `_id` to a display name.
 * @param {Function} props.onCancelProposal - Called with `proposal._id`.
 * @param {Function} props.onVoteProposal - Called with `(proposal._id, "yes" | "no")`.
 * @param {Function} [props.onProposalExpired] - Called once per expired proposal ID to refresh course state.
 * @param {Map} [props.departmentById] - Optional map of department `_id` -> doc.
 * @param {Map} [props.disciplineById] - Optional map of discipline `_id` -> doc.
 * @returns {JSX.Element}
 */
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
    onVoteProposal,
    onProposalExpired,
    departmentById,
    disciplineById
}) {
    const [nowMs, setNowMs] = useState(() => Date.now());
    const expiryRefreshRequestedRef = useRef(new Set());
    const onProposalExpiredRef = useRef(onProposalExpired);

    useEffect(() => {
        onProposalExpiredRef.current = onProposalExpired;
    }, [onProposalExpired]);

    useEffect(() => {
        const openProposals = [...myOpenProposals, ...incomingOpenProposals];
        const openIds = new Set(
            openProposals.map((p) => String(p?._id || "")).filter(Boolean)
        );

        for (const trackedId of expiryRefreshRequestedRef.current) {
            if (!openIds.has(trackedId)) {
                expiryRefreshRequestedRef.current.delete(trackedId);
            }
        }

        if (openProposals.length === 0) return;

        const tick = () => {
            const current = Date.now();
            setNowMs(current);

            const hasNewlyExpired = openProposals.some((proposal) => {
                const key = String(proposal?._id || "");
                if (!key) return false;

                const expiryMs = getProposalExpiryMs(proposal);
                if (expiryMs == null || current < expiryMs) return false;
                if (expiryRefreshRequestedRef.current.has(key)) return false;

                expiryRefreshRequestedRef.current.add(key);
                return true;
            });

            if (hasNewlyExpired) {
                onProposalExpiredRef.current?.();
            }
        };

        tick();
        const timer = setInterval(tick, COUNTDOWN_TICK_MS);
        return () => clearInterval(timer);
    }, [myOpenProposals, incomingOpenProposals]);

    const totalOpenCount = incomingOpenProposals.length + myOpenProposals.length;

    const renderProposalBody = (proposal) => {
        const proposer = getUserLabel(proposal.proposedBy);
        const targetTopic = topics.find((t) => t._id === proposal.topicId);

        switch (proposal.type) {
            case "join_course": {
                const applicant = getUserLabel(proposal.targetUserId);
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag className="collab-navy-tag">
                            {isBg ? "Заявка за присъединяване" : "Join Request"}
                        </Tag>
                        <Text strong style={{ color: "#ffffff" }}>{applicant}</Text>{" "}
                        <Text className="collab-navy-muted">
                            {isBg
                                ? "иска да стане участник в курса."
                                : "wants to join as a co-owner."}
                        </Text>
                    </div>
                );
            }

            case "edit_question":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag className="collab-navy-tag">
                            {isBg ? "Редакция на въпрос" : "Edit Question"}
                        </Tag>
                        <Text strong style={{ color: "#ffffff" }}>{proposer}</Text>{" "}
                        <Text className="collab-navy-muted">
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
                        <Tag className="collab-navy-tag-red">
                            {isBg ? "Изтриване на въпрос" : "Delete Question"}
                        </Tag>
                        <Text strong style={{ color: "#ffffff" }}>{proposer}</Text>{" "}
                        <Text className="collab-navy-muted">
                            {isBg
                                ? `предлага изтриване на въпрос от „${targetTopic?.title || "тема"}“.`
                                : `proposes deleting a question from "${targetTopic?.title || "topic"}".`}
                        </Text>
                    </div>
                );

            case "delete_topic":
                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag className="collab-navy-tag-red">
                            {isBg ? "Изтриване на тема" : "Delete Topic"}
                        </Tag>
                        <Text strong style={{ color: "#ffffff" }}>{proposer}</Text>{" "}
                        <Text className="collab-navy-muted">
                            {isBg
                                ? `предлага изтриване на тема „${targetTopic?.title || proposal.topicId}“.`
                                : `proposes deleting topic "${targetTopic?.title || proposal.topicId}".`}
                        </Text>
                    </div>
                );

            case "edit_course": {
                const meta = proposal.proposedCourseMeta || {};
                const hasDepartment = Object.prototype.hasOwnProperty.call(meta, "departmentId");
                const hasDiscipline = Object.prototype.hasOwnProperty.call(meta, "disciplineId");
                const departmentLabel = hasDepartment
                    ? resolveTaxonomyLabel(meta.departmentId, departmentById) ||
                    (isBg ? "(без департамент)" : "(none)")
                    : "";
                const disciplineLabel = hasDiscipline
                    ? resolveTaxonomyLabel(meta.disciplineId, disciplineById) ||
                    (isBg ? "(без дисциплина)" : "(none)")
                    : "";

                return (
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Tag className="collab-navy-tag">
                            {isBg ? "Промяна на курса" : "Update Course Info"}
                        </Tag>
                        <Text strong style={{ color: "#ffffff" }}>{proposer}</Text>{" "}
                        <Text className="collab-navy-muted">
                            {isBg
                                ? "предлага промяна на информацията за курса:"
                                : "proposes updating course info:"}
                        </Text>
                        <div style={{ marginTop: 4 }}>
                            {meta.title && (
                                <div>
                                    <Text strong style={{ color: "#ffffff" }}>
                                        {isBg ? "Заглавие:" : "Title:"}{" "}
                                    </Text>
                                    <Text style={{ color: "#ffffff" }}>{meta.title}</Text>
                                </div>
                            )}
                            {hasDepartment && (
                                <div>
                                    <Text strong style={{ color: "#ffffff" }}>
                                        {isBg ? "Департамент:" : "Department:"}{" "}
                                    </Text>
                                    <Text style={{ color: "#ffffff" }}>{departmentLabel}</Text>
                                </div>
                            )}
                            {hasDiscipline && (
                                <div>
                                    <Text strong style={{ color: "#ffffff" }}>
                                        {isBg ? "Дисциплина:" : "Discipline:"}{" "}
                                    </Text>
                                    <Text style={{ color: "#ffffff" }}>{disciplineLabel}</Text>
                                </div>
                            )}
                        </div>
                    </div>
                );
            }

            default:
                return null;
        }
    };

    const renderCountdownTag = (proposal) => {
        const label = formatRemainingCountdown(proposal, isBg, nowMs);
        if (!label) return null;
        return (
            <Tag
                className="collab-navy-tag"
                icon={<ClockCircleOutlined />}
                style={{ margin: 0 }}
            >
                {label}
            </Tag>
        );
    };

    return (
        <Card
            className="collab-navy-card proposals-card-unclipped"
            style={{ marginBottom: 24, overflow: "visible" }}
            styles={{
                header: { overflow: "visible", paddingInline: 16, minHeight: 52 },
                body: { padding: "12px 12px" }
            }}
            title={
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 14,
                        paddingBlock: 6,
                        paddingRight: 8,
                        color: "#ffffff",
                        overflow: "visible"
                    }}
                >
                    <Badge
                        className="collab-navy-badge"
                        count={totalOpenCount}
                        size="small"
                        overflowCount={99}
                        offset={[1, 2]}
                        styles={{
                            root: {
                                display: "inline-flex",
                                alignItems: "center",
                                overflow: "visible"
                            },
                            indicator: {
                                boxShadow: "0 0 0 2px var(--collab-navy-surface, #092b4d)"
                            }
                        }}
                    >
                        <AuditOutlined
                            style={{
                                fontSize: 18,
                                color: "var(--collab-navy-text-light)"
                            }}
                        />
                    </Badge>
                    <span>
                        {isBg
                            ? "Отворени предложения за гласуване"
                            : "Open Proposals (Majority Vote)"}
                    </span>
                </div>
            }
        >
            {totalOpenCount === 0 ? (
                <Empty
                    className="collab-navy-empty"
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
                                style={{ display: "block", marginBottom: 10, color: "#ffffff" }}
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
                                {myOpenProposals.map((proposal) => {
                                    const proposalId = proposal._id;

                                    return (
                                        <Card key={proposalId} size="small" className="collab-navy-subcard">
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
                                                                className="collab-navy-muted"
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
                                                        <Tag className="collab-navy-tag-green" style={{ margin: 0 }}>
                                                            {isBg ? "За:" : "Yes:"}{" "}
                                                            {proposal.yesCount}
                                                        </Tag>
                                                        <Tag className="collab-navy-tag-red" style={{ margin: 0 }}>
                                                            {isBg
                                                                ? "Против:"
                                                                : "No:"}{" "}
                                                            {proposal.noCount}
                                                        </Tag>
                                                        {renderCountdownTag(proposal)}
                                                        <Text
                                                            className="collab-navy-muted"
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
                                                        className="collab-navy-danger-btn"
                                                        size="small"
                                                        icon={<CloseOutlined />}
                                                        loading={
                                                            cancellingProposalId ===
                                                            proposalId
                                                        }
                                                        disabled={Boolean(
                                                            cancellingProposalId
                                                        )}
                                                        onClick={() =>
                                                            onCancelProposal(proposalId)
                                                        }
                                                    >
                                                        {isBg ? "Отмени" : "Cancel"}
                                                    </Button>
                                                </div>
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>

                            {incomingOpenProposals.length > 0 && (
                                <Divider className="collab-navy-divider" style={{ margin: "16px 0" }} />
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
                                <Text strong style={{ color: "#ffffff" }}>
                                    {isBg
                                        ? `Предложения от съсобственици (${incomingOpenProposals.length})`
                                        : `Co-Owner Proposals to Vote On (${incomingOpenProposals.length})`}
                                </Text>
                            )}

                            {incomingOpenProposals.map((proposal) => {
                                const proposalId = proposal._id;
                                const myVote = Array.isArray(proposal.votes)
                                    ? proposal.votes.find(
                                        (v) => v.userId === userId
                                    )?.choice || null
                                    : null;
                                const yesKey = `${proposalId}:yes`;
                                const noKey = `${proposalId}:no`;

                                return (
                                    <Card key={proposalId} size="small" className="collab-navy-subcard">
                                        {renderProposalBody(proposal)}

                                        {proposal.reason && (
                                            <div
                                                style={{
                                                    marginTop: 6,
                                                    overflowWrap: "anywhere"
                                                }}
                                            >
                                                <Text
                                                    className="collab-navy-muted"
                                                    style={{ fontSize: 12 }}
                                                >
                                                    {isBg
                                                        ? "Причина:"
                                                        : "Reason:"}{" "}
                                                    {proposal.reason}
                                                </Text>
                                            </div>
                                        )}

                                        <Divider className="collab-navy-divider" style={{ margin: "10px 0" }} />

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
                                                <Tag className="collab-navy-tag-green" style={{ margin: 0 }}>
                                                    {isBg ? "За:" : "Yes:"}{" "}
                                                    {proposal.yesCount}
                                                </Tag>
                                                <Tag className="collab-navy-tag-red" style={{ margin: 0 }}>
                                                    {isBg
                                                        ? "Против:"
                                                        : "No:"}{" "}
                                                    {proposal.noCount}
                                                </Tag>
                                                {renderCountdownTag(proposal)}
                                                <Text
                                                    className="collab-navy-muted"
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
                                                    className={
                                                        myVote === "yes"
                                                            ? undefined
                                                            : "collab-navy-action-btn"
                                                    }
                                                    icon={<CheckOutlined />}
                                                    loading={
                                                        votingKey === yesKey
                                                    }
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        onVoteProposal(
                                                            proposalId,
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
                                                    className={
                                                        myVote === "no"
                                                            ? "collab-navy-danger-btn"
                                                            : "collab-navy-action-btn"
                                                    }
                                                    icon={<CloseOutlined />}
                                                    loading={
                                                        votingKey === noKey
                                                    }
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        onVoteProposal(
                                                            proposalId,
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