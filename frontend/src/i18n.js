import bgAntd from "antd/locale/bg_BG";
import enAntd from "antd/locale/en_US";


const STORAGE_KEY = "quiz_ui_lang";

export const TRANSLATIONS = {
    en: {
        langName: "EN",
        switchLangTooltip: "Switch language",
        // CourseSelector
        buildQuiz: "Build Quiz",
        buildQuizSubtitle:
            "Select a course first, then choose one or more topics",
        loadingCourses: "Loading courses from server...",
        unableToLoadCourses: "Unable to Load Courses",
        noCoursesAvailable: "No Courses Available",
        noCoursesDescription: "No courses were returned by the server.",
        selectCourse: "1. Select Course",
        chooseCoursePlaceholder: "Choose a course...",
        selectTopics: "2. Select Topics",
        chooseTopicsPlaceholder: (courseTitle) => `Choose topics from ${courseTitle}...`,
        allTopics: (count) => `All Topics (${count})`,
        selectTopicsToAdd: "Select topics to add",
        addTopicsButton: (count, qCount) =>
            `Add ${count} Topic${count !== 1 ? "s" : ""} (${qCount} Q)`,
        addedParts: (count) => `Added Quiz Parts (${count})`,
        totalQuestions: (n) => `${n} total question${n !== 1 ? "s" : ""}`,
        noTopicsAddedYet:
            "No topics added yet. Select a course and topics above to build your quiz.",
        questionCountLabel: (n) => `${n} question${n !== 1 ? "s" : ""}`,
        remove: "Remove",
        startBigScreen: "Start Big Screen",
        // TeacherScreen
        quizHeader: "Quiz",
        studentsConnected: (n) =>
            `${n} Student${n !== 1 ? "s" : ""} Connected`,
        endSession: "End Session",
        unableToStartRoom: "Unable to Start Room",
        generatingRoom: "Generating room & questions on server...",
        submissions: "Submissions:",
        correctAnswer: "Correct Answer",
        votesSummary: (votes, pct) => `${votes} votes (${pct}%)`,
        nextQuestion: "Next Question",
        revealAnswers: "Reveal Answers",
        answersRevealed: "Answers Revealed",
        qrTitle: "QR Join Code",
        qrInstruction: "Scan with mobile camera or visit:",
        // StudentScreen
        waitingForRoom: "Waiting for room...",
        questionOf: (cur, total) => `Question ${cur} of ${total}`,
        correct: "Correct",
        yourPick: "Your Answer",
        waitingForNextQuestion: "Waiting for next question...",
        answerSubmittedHint:
            "Answer submitted! You can change it until answers are revealed.",
        selectAnswerPrompt: "Select an answer",
        explanationLabel: "Explanation",
        practiceModeBadge: "Solo Practice",
        checkAnswer: "Check Answer",
        nextQuestion: "Next Question",
        finishPractice: "Finish Practice",
        practiceCompleteTitle: "Practice Complete",
        scoreSummary: (correct, total) => `You scored ${correct} out of ${total}`,
        restartPractice: "Try Again",
        backToCourses: "Choose Another Quiz",
        loadingPracticeQuiz: "Preparing your practice quiz...",
        unableToStartPractice: "Unable to start practice quiz",
        startSoloPractice: "Start Solo Practice",
        buildQuizSubtitle:
            "Pick a course and topics",
        sliderHint: (chosen, max) =>
            `Questions from this part: ${chosen} of ${max} available (slide to adjust)`,
        startBigScreen: "Start Live Room",
        startBigScreenHint:
            "Opens the host/projector view with a room code. Students can join and answer in real time.",
        startSoloPractice: "Start Solo Practice",
        startSoloPracticeHint:
            "Take the quiz on your own at your pace with instant answer reveals and a final score.",
        addTopic: "Add Topic",
        addTopics: "Add Topics",
        continueToSetup: "Continue to Quiz Setup",
        backToCourses: "Back to Courses",
        configurePartsTitle: "Review & Configure Quiz",
        configurePartsSubtitle:
            "Adjust how many questions each topic contributes using the sliders, remove topics you do not want, or go back to add more courses.",
        selectedTopicsCount: (count) =>
            count === 1 ? "1 topic selected" : `${count} topics selected`,
        addMoreCourses: "Add More Courses",

        // Start Test Modal
        startTest: "Start Test",
        startTestModalTitle: "Start Test",
        startTestModalDescription:
            "How would you like to take the test?",
        createRoom: "Create a Room",
        takeItAlone: "Take It Alone",
        profileSetupTitle: "Profile Required to Create & Collaborate",
        profileSetupDescription:
            "Taking practice quizzes and joining live rooms works without a profile. To create courses, propose edits, or vote with co-owners, generate a lightweight profile.",
        howProfilesWorkTitle: "How it works:",
        profileBulletNoEmail: "No email, password, or personal details required.",
        profileBulletRecoveryCode: "You receive a unique recovery code.",
        profileBulletKeepSafe: "Keep that code to restore access on another device or browser.",
        generateProfile: "Generate My Profile",
        orDivider: "or",
        haveRecoveryCode: "I Already Have a Recovery Code",
        profileCreatedTitle: "Profile Created — Save Your Code",
        recoveryCodeWarning:
            "This recovery code is the only way to restore your profile and course access if you clear browser storage or switch devices.",
        copyCode: "Copy",
        recoveryCodeCopied: "Recovery code copied",
        recoveryCodeCopyFailed: "Could not copy automatically — please save it manually.",
        confirmRecoveryCodeSaved: "I have saved my recovery code in a safe place",
        continueAction: "Continue",
        restoreProfileTitle: "Restore Existing Profile",
        restoreProfileDescription: "Enter your recovery code to reconnect your existing profile.",
        restoreProfileAction: "Restore Profile",
        profileRestored: "Profile restored",
        profileCreateError: "Unable to generate profile.",
        invalidRecoveryCode: "Invalid recovery code.",
        backAction: "Back",

    },
    bg: {
        langName: "БГ",
        switchLangTooltip: "Смяна на езика",
        // CourseSelector
        buildQuiz: "Създаване на тест",
        buildQuizSubtitle:
            "Първо изберете курс, след което изберете една или повече теми за сесията.",
        loadingCourses: "Зареждане на курсовете от сървъра...",
        unableToLoadCourses: "Курсовете не могат да бъдат заредени",
        noCoursesAvailable: "Няма налични курсове",
        noCoursesDescription: "Сървърът не върна никакви курсове.",
        selectCourse: "1. Изберете курс",
        chooseCoursePlaceholder: "Изберете курс...",
        selectTopics: "2. Изберете теми",
        chooseTopicsPlaceholder: (courseTitle) =>
            `Изберете теми от ${courseTitle}...`,
        allTopics: (count) => `Всички теми (${count})`,
        selectTopicsToAdd: "Изберете теми за добавяне",
        addTopicsButton: (count, qCount) =>
            `Добави ${count} ${count === 1 ? "тема" : "теми"} (${qCount} в.)`,
        addedParts: (count) => `Добавени части на теста (${count})`,
        totalQuestions: (n) =>
            `Общо ${n} ${n === 1 ? "въпрос" : "въпроса"}`,
        noTopicsAddedYet:
            "Все още няма добавени теми. Изберете курс и теми по-горе, за да съставите теста.",
        questionCountLabel: (n) => `${n} ${n === 1 ? "въпрос" : "въпроса"}`,
        remove: "Премахни",
        startBigScreen: "Стартирай голям екран",
        // TeacherScreen
        quizHeader: "Тест",
        studentsConnected: (n) =>
            `${n} ${n === 1 ? "свързан студент" : "свързани студенти"}`,
        endSession: "Приключи сесията",
        unableToStartRoom: "Стаята не може да стартира",
        generatingRoom: "Създаване на стая и въпроси на сървъра...",
        submissions: "Изпратени отговори:",
        correctAnswer: "Верен отговор",
        votesSummary: (votes, pct) =>
            `${votes} ${votes === 1 ? "глас" : "гласа"} (${pct}%)`,
        nextQuestion: "Следващ въпрос",
        revealAnswers: "Покажи отговорите",
        answersRevealed: "Отговорите са показани",
        qrTitle: "QR код за вход",
        qrInstruction: "Сканирайте с камерата на телефона или посетете:",
        // StudentScreen
        waitingForRoom: "Изчакване на стая...",
        questionOf: (cur, total) => `Въпрос ${cur} от ${total}`,
        correct: "Вярно",
        yourPick: "Вашият отговор",
        waitingForNextQuestion: "Изчакване на следващия въпрос...",
        answerSubmittedHint:
            "Отговорът е изпратен! Можете да го промените, докато отговорите не бъдат показани.",
        selectAnswerPrompt: "Изберете отговор",
        explanationLabel: "Обяснение",
        practiceModeBadge: "Самостоятелна практика",
        checkAnswer: "Провери отговора",
        nextQuestion: "Следващ въпрос",
        finishPractice: "Завърши теста",
        practiceCompleteTitle: "Тестът е завършен",
        scoreSummary: (correct, total) => `Резултат: ${correct} от ${total} верни`,
        restartPractice: "Опитай отново",
        backToCourses: "Избери друг тест",
        loadingPracticeQuiz: "Подготвяне на теста...",
        unableToStartPractice: "Неуспешно зареждане на теста",
        startSoloPractice: "Започни самостоятелна практика",
        buildQuizSubtitle:
            "Изберете курс и теми.",
        sliderHint: (chosen, max) =>
            `Въпроси от тази част: ${chosen} от ${max} налични (плъзнете за промяна)`,
        startBigScreen: "Стартирай стая на живо",
        startBigScreenHint:
            "Отваря екрана за водещ/проектор с код за стая. Студентите могат да се присъединят и да отговарят в реално време.",
        startSoloPractice: "Започни самостоятелна практика",
        startSoloPracticeHint:
            "Решете теста самостоятелно със свое темпо с незабавна проверка и краен резултат.",
        addTopic: "Добави тема",
        addTopics: "Добави теми",
        continueToSetup: "Продължи към настройка",
        backToCourses: "Назад към курсовете",
        configurePartsTitle: "Преглед и настройка на теста",
        configurePartsSubtitle:
            "Задайте броя въпроси за всяка тема чрез плъзгачите, премахнете ненужни теми или се върнете, за да добавите още курсове.",
        selectedTopicsCount: (count) =>
            count === 1 ? "Избрана е 1 тема" : `Избрани са ${count} теми`,
        addMoreCourses: "Добави още курсове",

        // Start Test Modal
        startTest: "Стартирай теста",
        startTestModalTitle: "Стартирай теста",
        startTestModalDescription:
            "Как искате да проведете теста?",
        createRoom: "Създай стая",
        takeItAlone: "Реши самостоятелно",
        profileSetupTitle: "Необходим е профил за създаване и съвместна работа",
        profileSetupDescription:
            "Практическите тестове и стаите на живо работят и без профил. За да създавате курсове, да предлагате промени или да гласувате, създайте профил.",
        howProfilesWorkTitle: "Как работи:",
        profileBulletNoEmail: "Не се изискват имейл, парола или лични данни.",
        profileBulletRecoveryCode: "Получавате уникален код за възстановяване.",
        profileBulletKeepSafe: "Запазете кода, за да възстановите достъпа си на друго устройство или браузър.",
        generateProfile: "Създай моя профил",
        orDivider: "или",
        haveRecoveryCode: "Вече имам код за възстановяване",
        profileCreatedTitle: "Профилът е създаден — запазете кода си",
        recoveryCodeWarning:
            "Този код за възстановяване е единственият начин да възстановите профила и достъпа си до курсовете, ако изчистите данните на браузъра или смените устройството.",
        copyCode: "Копирай",
        recoveryCodeCopied: "Кодът за възстановяване е копиран",
        recoveryCodeCopyFailed: "Автоматичното копиране не успя — запишете кода ръчно.",
        confirmRecoveryCodeSaved: "Запазих кода си за възстановяване на сигурно място",
        continueAction: "Продължи",
        restoreProfileTitle: "Възстановяване на съществуващ профил",
        restoreProfileDescription: "Въведете вашия код за възстановяване, за да възстановите профила си.",
        restoreProfileAction: "Възстанови профила",
        profileRestored: "Профилът е възстановен",
        profileCreateError: "Неуспешно създаване на профил.",
        invalidRecoveryCode: "Невалиден код за възстановяване.",
        backAction: "Назад",


    }
};

export function getSavedLang() {
    try {
        // Read the previously saved language from localStorage
        const savedLang = localStorage.getItem(STORAGE_KEY);

        // Respect the user's saved language preference
        if (savedLang === "en") {
            return "en";
        }

        if (savedLang === "bg") {
            return "bg";
        }

        // No valid language is saved, so default to Bulgarian
        return "bg";
    } catch (error) {
        // localStorage may be unavailable or blocked.
        // Fall back to Bulgarian in that case as well.
        return "bg";
    }
}

export function saveLang(lang) {
    try {
        localStorage.setItem(STORAGE_KEY, lang === "bg" ? "bg" : "en");
    } catch {
        // Ignore storage errors in restricted contexts
    }
}

export function getAntdLocale(lang) {
    return lang === "bg" ? bgAntd : enAntd;
}
