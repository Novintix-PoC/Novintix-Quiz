# Quiz Live: requirements record

Last updated: 17 Nov 2026, 18:22 IST (build 2026.11.17-1822)

Status key: **Live** = on the live site (build 2026.11.13-1618). **Local** = built and tested in the local copy, not deployed. **Pending** = agreed, not built. **Open** = not yet decided. **Idea** = discussed only.

Working rules agreed with the user:
- Confirm the scope before building anything new.
- Do not deploy. The user deploys from their PC with "Deploy to Azure.bat" (GitHub `main` → GitHub Actions → Azure App Service).
- Keep the live game working as it is. New features are added as separate types, not by changing the live flow.
- Keep the Worker name `quiz-live` in any zip meant for live.

---

## 1. Existing app (Live)

- Host sign-in with a host ID and password. The first sign-in uses the host PIN set at deploy time.
- Quiz library: create, edit, import and export quizzes. Live games with a host-controlled pace and a live leaderboard.
- Practice quizzes: one attempt per email, with timers and answers after each question.
- Groups: named lists of emails. A live game can be limited to listed people ("enforce" mode).
- Music and sound: a shared library (admin-only uploads, 5 MB per track, 1 MB per sound effect), profiles per host, shared default profiles that hosts can copy, random pools per picker, 0.5 s fades, a countdown tick, and a start cue and time-up sound.
- Join link: `/<quiz-title>/<CODE>`, with a labelled hyperlink on the lobby screen.
- Home page: Join box and Host sign-in card.
- Build labels show on the screen: "Live build <version> · <time> IST".

## 2. Race track dashboard (built locally in 2026.11.20-0718)

Not built in the live app. Mockup files exist in the scratchpad folder.

- The host chooses the theme in game setup: **Off, Cars, Horses, Runners, Rockets**. No random option (the user said "no need of random").
- The theme is saved as the host's default, like the music profile.
- Each theme has its own track, drawn from start to finish:
  - **Cars:** a fixed circuit for every game, with fast corners, a hairpin, a chicane and a long straight. The shape follows the user's photo.
  - **Horses:** a derby oval with a starting gate.
  - **Runners:** a straight 100 m track with six lanes.
  - **Rockets:** a launch pad at the bottom and the Moon as the finish.
- Checkpoints: there is one checkpoint per question. The track is split into equal parts, so 10 questions give 10 checkpoints (Q1 to Q10).
- Positions after each question (user's rule, as I understood it):
  - The leader's score is the benchmark for that question's checkpoint, and the leader sits on it.
  - Every other player sits at the same fraction of the way to the checkpoint as their score is of the leader's score. A score of 0 is the start line.
  - Example: after Q1, P3 (503) is the leader and sits on Q1. After Q2, P1 (800) is the leader and sits on Q2.
  - **Open:** the user said "based on the scale of scoring". I used the proportional rule above. If they meant the gap to the leader, this needs to change.
- Players with the same spot are shown side by side, so they stay visible.
- Open questions: whether players see the track on their own phones, whether racers keep their avatars or use theme icons, and whether players can choose their own racer.
- Reduced-motion and phone layouts were discussed but not designed.

Mockup files (in the scratchpad folder):
- `race-dashboard.html`: dashboard mock
- `race-track-layout.html`: circuit layout
- `race-positions.html`: player positions from scores (editable)

Local copy with no race feature: `/home/claude/quiz-race` (zipped as `quiz-race-local.zip`).

## 3. Question-bank test (Local, not deployed)

A separate test type in the same app. The live game workflow is not changed.

**Topic banks**
- Each topic (for example Excel or Safety) is its own bank. Inside a bank, questions have categories (for example Shortcuts, UI, Formulas).
- The host creates, renames and deletes banks. A bank that still has tests cannot be deleted.
- A test draws from one bank only.

**Question bank**
- Five question types, the same as the live quiz: multiple choice (one or more right answers), true/false, typed answer, matching pairs, and picture (tap a box).
- Each question has a **category** (inside its bank) and a **difficulty** (easy, medium, hard).
- **Edit questions** opens the bank in the same editor as the Live quiz (same cards, types, pictures, matching pairs, move, shuffle). Pictures are uploaded and a box is drawn by dragging.
- **Copy a live quiz into a bank** (Live quiz editor, "Copy to question bank"): pick an existing bank or a new one named after the quiz. Every question is copied with category = the quiz title and difficulty = Medium; both can be changed in the bank.
- **Move a question to a live quiz** (bank editor, "→ Live quiz"): the question is added to the end of the chosen quiz and removed from the bank. Its category and difficulty are not kept. The bank must be saved first.
- **Export** a bank as a JSON file (`kind: question-bank`, with the questions and their categories and difficulties).

**Draw rule (the user's rule)**
- Each draw row has a fixed category, a fixed difficulty (easy, medium or hard, never "any") and a count. The host chooses the counts.
- Every participant gets exactly those counts from the bank, with different random questions. Example: 2 Shortcuts medium + 1 Safety hard gives every player 2 and 1, from different questions.
- The test is refused if the bank does not have enough questions for a row, and the message names the row.

**Bank list and Launch**
- The Question-bank page is a list of banks. Each row has **Edit questions**, **Launch**, **Copy link** and **Export**. There is no separate Tests tab.
- **Launch** opens the settings for conducting the bank's test: title, seconds per question, opens and closes, the draw rows, groups and **Accepting attempts**. The first save creates the test; later saves edit it. On this screen each bank has one test.
- **Copy link** copies the player link only. It is enabled once the bank has been launched.
- No test code is shown or copyable on any host screen (the link carries it). The Self assessment list has no code copy either.
- Groups: the host ticks existing groups. If none are ticked, anyone with a work email can take it.
- **Accepting attempts** toggle per test: switching it off stops new attempts. It is separate from the start and end times.
- Start and end times (India time). Before the start, the page shows when it opens. After the end, it shows that it ended. A player who has started can finish after the end time. The host can change the window.

**Codes**
- Each test has a **10-character code** (kept in its link; not shown to the host): random letters and digits, no special characters, and look-alike characters (0, O, 1, I, L) are left out. Each email can take the test once.
- Practice quiz code: 8 characters (the practice link code). Live game code: 6 characters.
- One **Join** box on the home page takes all three. The server works out the type from the code length.

**Players**
- **Join, then lobby (same as Practice):** the player enters name and work email and presses Join. The lobby shows "You're in", the question count and timers, and **How to answer** for each question type in this test. Only the player sees it. Nothing is recorded until **Start test** is pressed, so going back does not use the one attempt.
- A work email is required, and players sign in with their Microsoft work account (Entra ID); the optional `ALLOWED_EMAIL_DOMAIN` app setting limits typed emails when sign-in is off.
- One attempt per email per test. Group check: matched by email only, not case-sensitive.
- Each question has its own timer. The server enforces it, and an unanswered question counts as missed.
- Players never receive the correct answers.
- **Answer screen (same as Live and Practice):** question on the left with the pill "Question N of M" and the timer bar; answers on the right with Submit. Choices use the lettered answers, several-answer questions tick boxes, true/false answers at once, matching is by tapping an item then its match, and pictures are tapped inside the box.
- **Report (same as the Live and Practice player report):** after finishing, the player opens the report and chooses **Save as PDF**. It has the Novintix Quiz header, the score, the breakdown by category and difficulty, and each question with the player's answer (green when right, red when wrong), the correct answer, points, and the rationale for a wrong answer.
- **Retake:** after finishing, a player can ask for a retake. The host approves or declines it (Results page). An approved player can start once more.
- Mixed answer types: multiple choice needs every right option to score. Text answers ignore case and punctuation.

**Results (host)**
- The host sees a **summary only**: how many took the test, how many finished, the average, how each category and difficulty did (with percentages), and each player's score. No question-by-question answers.
- Results appear on the Results page under the **Question-bank tests** tab, with the retake requests above it.
- The group a test was for is not shown on the results page (the user's choice).

**Checks run locally**
- Browser flow (ql-flow): create a bank, save questions, Launch and copy link, export, copy a live quiz into a bank, move a question into a live quiz. Passes.
- Picture-question save and reload for all five types (bank-types): passes.
- API checks for the new flow (topic banks, codes, Join lookup, draw rule, one attempt per email, retake request and approval, PDF, summary-only results, accepting toggle, bank delete rule): all pass.
- API checks for types, groups and schedule: pass after moving them to topic banks.
- Fairness: 20 simulated players on one test each got the same category and difficulty mix, with different questions.
- Browser (1366 px): bank bar and test list with Edit and the accepting toggle; Results question-bank tab with summary and retake list; player flow from the Join box, start, PDF link and retake request; no page errors.

## 4. Pending requests (agreed, not built)

- **Self Assessment (Local, built in 1002):** the practice feature is called Self Assessment in every place a person reads it. Results: one line per quiz (report, download all, delete all), retake requests above it.
- **Answer screen and report (built in 1735):** the answer screen uses the Live layout and controls, and the report uses the Live report layout (HTML, Save as PDF from the browser). The hand-written PDF was removed. Open: the Practice and Live screens still show a reading countdown; the question-bank test has none.
- **One player page (built in 1751):** the question-bank test runs on the same page as Live and Self assessment (play.html?qbank=KEY). There is one join screen. The old qtest.html only redirects, so old links still work. Join box codes and Copy link use the same page.
- **Join page (built in 1750):** the question-bank join uses the same "Join the quiz" page as the Live quiz (heading, labelled name and work email, Join). The test title is shown under the heading; the code is in the link, so there is no code field.
- **Player join (built in 1725):** the question-bank join is the Practice-style lobby with the same how-to-answer text. Open: the Practice and question-bank wording is copied in two files (play.js and qtest.html) and must be kept in step.
- **Question bank (Local, built in 1440):** the Edit questions view uses the Live quiz editor cards. Open: the header bar of that view is not yet the Live editor's header.

- **Test schedule (Local, built in 1822):** the host sets a start and end date and time for each test, in India time (IST). The server enforces it.
- **Results page rename (Local, built in 1822):** "Results" in the host menu and page heading.
- **Question-bank screens redesign (Local; full redesign still open):** make the host editor and the player test screens look and feel like the live quiz pages. Open: whether this covers only the question-bank pages or also the live quiz editor.
- **Race track dashboard:** built locally in 2026.11.20-0718 as a Quiz Host switch (off keeps the podium). Players' phones do not show the track yet.

## 5. Open decisions

- Race positions rule: decided as proportional to score (the leader sits at questions finished / total).
- Should the live game's multiple-choice hint ("this question has more than one right answer") stay? It is shared with live play, so it is not changed without the user's decision. It reveals during the question how many options are right.
- How long should a finished question-bank test stay on the Results page?
- Race: theme choice details (player view, racer style, whether players pick their racer).
- Whether matching pairs should support pictures in the editor.

## 6. Known issues and risks

- **Answer visibility in the live game (checked):** the live server sends the correct answers only at reveal. The one leak is the multiple-choice "more than one right answer" flag, which is sent during the question (see section 5). The question-bank player view never sends answers.
- **Accidental deploy:** the local copies keep the Worker name `quiz-live`. Deploying a copy overwrites the live site, so deploys are only done by the user from their PC.
- **Local data:** the local dev database contains test questions and test attempts from testing. Clear it before any real use (user's choice).
- **Unverified in a real browser:** the phone layout of the new screens. The host screens were checked at desktop width only (the user uses desktop).

## 7. Files and where they are

- Live project (1618): the user's zip `quiz-live-2026.11.13-1618.zip`
- Local copy with the question bank: `/home/claude/quiz-bank`, zipped as `quiz-bank-live.zip`
- Local copy for the race idea: `/home/claude/quiz-race`, zipped as `quiz-race-local.zip`
- This file: `/home/claude/quiz-bank/REQUIREMENTS.md`

**Architecture (single engine, in progress)**
- One player entry: /play?code=CODE. The code length decides the game: 6 live game, 8 self assessment, 10 question-bank test. Pretty live links (/<quiz-title>/<CODE>) stay; the title appears only in the link target, not in link text.
- No redirects. The old /play.html?practice=, /play.html?qbank=, /play?room= and /qtest.html links no longer work; hosts copy the new link from Launch and Results.
- Stored data keeps its existing names. Visible text uses Self assessment.
- Done (2026.11.19-1044): one solo engine for self assessment and question-bank tests (attempts, feedback after each answer for self assessment, retakes, reports). One self-paced player (qbank-play.js) with the lobby "Start test". The Live game no longer carries self-assessment code. The combined self-assessment report is removed; each person's report opens from their result.
- Still open: the lobby for the live game says "Waiting for the host" in its own component; the two lobbies share the same look but not the same code.
- Old self-assessment records (practice:*) are not migrated (user decision) and are not listed after this build. They must be downloaded from Quiz results before deploying.
