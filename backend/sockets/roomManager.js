import { buildStudentQuestion } from "../sanitizeQuestion.js";
import { generateQuizFromSelections } from "../services/quizCatalog.js";

const DEFAULT_ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_ROOM_CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

function normalizeId(value) {
    if (value == null) return "";
    return String(value).trim();
}

export function initRoomManager(
    io,
    {
        roomIdleTtlMs = DEFAULT_ROOM_IDLE_TTL_MS,
        roomCleanupIntervalMs = DEFAULT_ROOM_CLEANUP_INTERVAL_MS
    } = {}
) {
    /**
     * In-memory store of active quiz rooms:
     * roomId -> {
     *   roomId,
     *   teacherSocketId,
     *   title,
     *   disciplineId,
     *   departmentId,
     *   questions,
     *   totalQuestions,
     *   currentQuestionIndex,
     *   isRevealed,
     *   currentStudentQuestion,
     *   lastActiveAt,
     *   students: { [studentId]: { socketId } },
     *   answers: { [questionIndex]: { [studentId]: { selectedOptionId, timestamp } } }
     * }
     */
    const rooms = new Map();

    function generateUniqueRoomId(length = 6) {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let roomId = "";
        do {
            roomId = "";
            for (let i = 0; i < length; i++) {
                roomId += chars.charAt(Math.floor(Math.random() * chars.length));
            }
        } while (rooms.has(roomId));
        return roomId;
    }

    function generateUniqueStudentId(room) {
        let id = "";
        do {
            id = "stu_" + Math.random().toString(36).substring(2, 10);
        } while (room.students && room.students[id]);
        return id;
    }

    function getStudentCount(room) {
        return Object.keys(room.students || {}).length;
    }

    function computeQuestionStats(room, qIdx) {
        const question = room.questions?.[qIdx];
        const optionCounts = {};
        for (const opt of question?.options || []) {
            const oid = normalizeId(opt?._id);
            if (oid) {
                optionCounts[oid] = 0;
            }
        }

        const questionAnswers = room.answers?.[qIdx] || {};
        let answeredCount = 0;

        for (const record of Object.values(questionAnswers)) {
            const pickedId = normalizeId(record?.selectedOptionId);
            if (!pickedId) continue;
            answeredCount += 1;
            if (Object.prototype.hasOwnProperty.call(optionCounts, pickedId)) {
                optionCounts[pickedId] += 1;
            }
        }

        return { answeredCount, optionCounts };
    }

    function getStudentInitialState(room, studentId) {
        if (!room) return null;
        const qIdx = room.currentQuestionIndex;
        const myAnswer = room.answers?.[qIdx]?.[studentId] || null;
        const pickedId = normalizeId(myAnswer?.selectedOptionId);

        return {
            roomId: room.roomId,
            studentId,
            title: room.title,
            disciplineId: room.disciplineId ?? null,
            departmentId: room.departmentId ?? null,
            totalQuestions: room.totalQuestions,
            currentQuestionIndex: qIdx,
            isRevealed: room.isRevealed,
            currentQuestion: room.currentStudentQuestion,
            studentCount: getStudentCount(room),
            mySelectedOptionId: pickedId || null
        };
    }

    function getTeacherInitialState(room) {
        if (!room) return null;
        const qIdx = room.currentQuestionIndex;
        const stats = computeQuestionStats(room, qIdx);

        return {
            roomId: room.roomId,
            title: room.title,
            disciplineId: room.disciplineId ?? null,
            departmentId: room.departmentId ?? null,
            questions: room.questions,
            totalQuestions: room.totalQuestions,
            currentQuestionIndex: qIdx,
            isRevealed: room.isRevealed,
            studentCount: getStudentCount(room),
            answeredCount: stats.answeredCount,
            optionCounts: stats.optionCounts
        };
    }

    function emitQuestionSync(room) {
        const qIdx = room.currentQuestionIndex;
        const fullQuestion = room.questions[qIdx];
        const stats = computeQuestionStats(room, qIdx);

        io.to(room.roomId).emit("room:questionSync", {
            currentQuestionIndex: qIdx,
            isRevealed: room.isRevealed,
            currentQuestion: room.currentStudentQuestion
        });

        if (room.teacherSocketId) {
            io.to(room.teacherSocketId).emit("teacher:questionSync", {
                currentQuestionIndex: qIdx,
                isRevealed: room.isRevealed,
                question: fullQuestion,
                answeredCount: stats.answeredCount,
                optionCounts: stats.optionCounts
            });
        }
    }

    function emitPresenceUpdate(room) {
        const studentCount = getStudentCount(room);

        io.to(room.roomId).emit("room:presence", { studentCount });

        if (room.teacherSocketId) {
            io.to(room.teacherSocketId).emit("teacher:roster", { studentCount });
        }
    }

    function removeRoom(roomId) {
        const room = rooms.get(roomId);
        if (!room) return;
        rooms.delete(roomId);
        io.to(roomId).emit("room:closed", { roomId });
    }

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [roomId, room] of rooms.entries()) {
            if (now - (room.lastActiveAt || 0) >= roomIdleTtlMs) {
                removeRoom(roomId);
            }
        }
    }, roomCleanupIntervalMs);

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    io.on("connection", (socket) => {
        socket.on("teacher:initRoom", async ({ roomId, selections }, callback) => {
            try {
                let targetRoomId = roomId;
                let room = targetRoomId ? rooms.get(targetRoomId) : null;

                if (!room) {
                    if (!Array.isArray(selections) || selections.length === 0) {
                        if (typeof callback === "function") {
                            callback({
                                ok: false,
                                error: "Course selections are required to create a room"
                            });
                        }
                        return;
                    }

                    const generatedQuiz = await generateQuizFromSelections(selections);
                    if (!generatedQuiz.questions || generatedQuiz.questions.length === 0) {
                        if (typeof callback === "function") {
                            callback({
                                ok: false,
                                error: "No questions generated for the selected courses"
                            });
                        }
                        return;
                    }

                    targetRoomId = targetRoomId || generateUniqueRoomId();
                    const firstQuestion = generatedQuiz.questions[0];

                    room = {
                        roomId: targetRoomId,
                        teacherSocketId: socket.id,
                        title: generatedQuiz.title,
                        disciplineId: generatedQuiz.disciplineId ?? null,
                        departmentId: generatedQuiz.departmentId ?? null,
                        questions: generatedQuiz.questions,
                        totalQuestions: generatedQuiz.questions.length,
                        currentQuestionIndex: 0,
                        isRevealed: false,
                        currentStudentQuestion: buildStudentQuestion(firstQuestion, false),
                        lastActiveAt: Date.now(),
                        students: {},
                        answers: {}
                    };
                    rooms.set(targetRoomId, room);
                } else {
                    room.teacherSocketId = socket.id;
                    room.lastActiveAt = Date.now();
                }

                socket.join(targetRoomId);
                const teacherState = getTeacherInitialState(room);
                socket.emit("teacher:state", teacherState);

                if (typeof callback === "function") {
                    callback({
                        ok: true,
                        roomId: targetRoomId,
                        state: teacherState
                    });
                }
            } catch (err) {
                console.error("Error initializing room:", err);
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Failed to initialize quiz room" });
                }
            }
        });

        socket.on("teacher:syncQuestion", ({ roomId, questionIndex, isRevealed }, callback) => {
            const room = rooms.get(roomId);
            if (!room) {
                if (typeof callback === "function") callback({ ok: false, error: "Room not found" });
                return;
            }

            if (room.teacherSocketId && room.teacherSocketId !== socket.id) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Unauthorized teacher action" });
                }
                return;
            }

            const qIdx = Math.max(
                0,
                Math.min(Number(questionIndex) || 0, room.questions.length - 1)
            );
            const revealFlag = Boolean(isRevealed);

            if (room.currentQuestionIndex === qIdx && room.isRevealed === revealFlag) {
                if (typeof callback === "function") callback({ ok: true, unchanged: true });
                return;
            }

            const question = room.questions[qIdx];
            room.currentQuestionIndex = qIdx;
            room.isRevealed = revealFlag;
            room.currentStudentQuestion = buildStudentQuestion(question, revealFlag);
            room.lastActiveAt = Date.now();

            emitQuestionSync(room);

            if (typeof callback === "function") {
                callback({ ok: true });
            }
        });

        socket.on("teacher:endSession", ({ roomId }, callback) => {
            const room = rooms.get(roomId);
            if (room && room.teacherSocketId && room.teacherSocketId !== socket.id) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Unauthorized teacher action" });
                }
                return;
            }

            removeRoom(roomId);
            if (typeof callback === "function") {
                callback({ ok: true });
            }
        });

        socket.on("student:join", ({ roomId, studentId } = {}, callback) => {
            if (!roomId) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Missing roomId" });
                }
                return;
            }

            const room = rooms.get(roomId);
            if (!room) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Room does not exist" });
                }
                socket.emit("room:closed", { roomId });
                return;
            }

            const wasAlreadyPresent = Boolean(studentId && room.students[studentId]);
            const assignedStudentId = wasAlreadyPresent
                ? studentId
                : generateUniqueStudentId(room);

            socket.join(roomId);
            room.students[assignedStudentId] = { socketId: socket.id };
            room.lastActiveAt = Date.now();

            if (!wasAlreadyPresent) {
                emitPresenceUpdate(room);
            }

            const studentState = getStudentInitialState(room, assignedStudentId);
            socket.emit("room:state", studentState);

            if (typeof callback === "function") {
                callback({
                    ok: true,
                    studentId: assignedStudentId,
                    state: studentState
                });
            }
        });

        socket.on("student:submitAnswer", ({ roomId, studentId, optionId }, callback) => {
            const room = rooms.get(roomId);
            if (!room) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Room not found" });
                }
                return;
            }

            if (!studentId || !room.students[studentId]) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Student not registered in room" });
                }
                return;
            }

            if (room.isRevealed || !room.currentStudentQuestion) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Answers are already revealed" });
                }
                return;
            }

            const cleanOptionId = normalizeId(optionId);
            const activeQuestion = room.questions[room.currentQuestionIndex];
            const validOption = activeQuestion?.options?.some(
                (opt) => normalizeId(opt?._id) === cleanOptionId
            );
            if (!cleanOptionId || !validOption) {
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Invalid optionId for current question" });
                }
                return;
            }

            socket.join(roomId);
            room.students[studentId].socketId = socket.id;

            const qIdx = room.currentQuestionIndex;
            if (!room.answers[qIdx]) {
                room.answers[qIdx] = {};
            }

            const existing = room.answers[qIdx][studentId];
            const answerChanged =
                !existing || normalizeId(existing.selectedOptionId) !== cleanOptionId;

            const record = {
                selectedOptionId: cleanOptionId,
                timestamp: Date.now()
            };
            room.answers[qIdx][studentId] = record;
            room.lastActiveAt = Date.now();

            if (answerChanged && room.teacherSocketId) {
                const stats = computeQuestionStats(room, qIdx);
                io.to(room.teacherSocketId).emit("teacher:answerUpdate", {
                    questionIndex: qIdx,
                    answeredCount: stats.answeredCount,
                    optionCounts: stats.optionCounts
                });
            }

            if (typeof callback === "function") {
                callback({ ok: true, selectedOptionId: cleanOptionId });
            }
        });

        socket.on("disconnect", () => {
            for (const [roomId, room] of rooms.entries()) {
                if (room.teacherSocketId === socket.id) {
                    removeRoom(roomId);
                    continue;
                }

                let studentChanged = false;
                for (const [sid, sInfo] of Object.entries(room.students)) {
                    if (sInfo.socketId === socket.id) {
                        delete room.students[sid];
                        studentChanged = true;
                    }
                }

                if (studentChanged) {
                    room.lastActiveAt = Date.now();
                    emitPresenceUpdate(room);
                }
            }
        });
    });

    return {
        getRoom: (roomId) => rooms.get(roomId),
        getActiveRoomCount: () => rooms.size,
        getStudentCount,
        stopCleanupTimer: () => clearInterval(cleanupTimer)
    };
}